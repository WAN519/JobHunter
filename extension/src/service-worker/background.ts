import { evaluate } from '../shared/api'
import { loadSettings } from '../shared/settings'
import type {
  ExtensionMessage,
  Profile,
  ScrapedJD,
  ScrapedListing,
} from '../shared/types'
import { runBatchScrape } from './batch-runner'

const ALARM_NAME = 'batchScrape'

// Open the side panel when the user clicks the toolbar action.
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((e) => console.error('[JobHunter] setPanelBehavior failed', e))

chrome.runtime.onInstalled.addListener(() => {
  console.log('[JobHunter] installed')
  void setupAlarm()
})

chrome.runtime.onStartup.addListener(() => {
  void setupAlarm()
})

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    console.log('[JobHunter] alarm fired, running batch')
    void runBatchScrape().then(
      (r) =>
        console.log(
          '[JobHunter] batch done',
          r.newJdsOpened,
          'new,',
          r.errors.length,
          'errors',
        ),
      (e) => console.error('[JobHunter] batch crashed', e),
    )
  }
})

chrome.runtime.onMessage.addListener(
  (message: ExtensionMessage, _sender, sendResponse) => {
    if (message?.type === 'JD_DETAIL_SCRAPED') {
      void saveScrapedJd(message.payload).then(() => sendResponse({ ok: true }))
      return true
    }
    if (message?.type === 'SEARCH_LISTINGS_SCRAPED') {
      void saveScrapedListings(message.payload).then(() =>
        sendResponse({ ok: true }),
      )
      return true
    }
    if (message?.type === 'BATCH_RUN_NOW') {
      // Don't block the message channel; the batch runs ~minutes.
      // Side panel polls chrome.storage.onChanged to see results stream in.
      void runBatchScrape().then(
        (r) =>
          console.log(
            '[JobHunter] manual batch done',
            r.newJdsOpened,
            'new,',
            r.errors.length,
            'errors',
          ),
        (e) => console.error('[JobHunter] manual batch crashed', e),
      )
      sendResponse({ ok: true })
      return false
    }
    return false
  },
)

async function setupAlarm(): Promise<void> {
  const settings = await loadSettings()
  await chrome.alarms.clear(ALARM_NAME)
  await chrome.alarms.create(ALARM_NAME, {
    periodInMinutes: settings.batchIntervalMinutes,
  })
}

async function saveScrapedJd(jd: ScrapedJD): Promise<void> {
  const key = `jd:${jd.jobId}`
  const prev = (await chrome.storage.local.get(key))[key] as ScrapedJD | undefined
  // A re-scrape that captured different text (e.g. after a scraper fix) makes
  // the old score meaningless — clear it so autoEvaluate scores the new text.
  if (prev && prev.description !== jd.description) {
    await chrome.storage.local.remove(`result:${jd.jobId}`)
  }
  await chrome.storage.local.set({ [key]: jd })
  console.log('[JobHunter] saved JD', jd.jobId)
  void autoEvaluate(jd)
}

// Auto-evaluate a job the moment it's scraped (analyzer-only, cheap Haiku) so
// matches surface in Matches as the user browses LinkedIn — no manual click.
// Foreground page loads are the only reliable way to get a JD body (LinkedIn
// serves empty pages to automated background loads), so this rides on the
// user's normal browsing. Skips if already evaluated or no profile yet.
async function autoEvaluate(jd: ScrapedJD): Promise<void> {
  if (!jd.description) return
  const resultKey = `result:${jd.jobId}`
  const stored = await chrome.storage.local.get([resultKey, 'profile'])
  if (stored[resultKey]) return
  const profile = stored.profile as Profile | undefined
  if (!profile) return
  try {
    const result = await evaluate(jd.description, profile, false, true)
    await chrome.storage.local.set({ [resultKey]: result })
    console.log('[JobHunter] auto-evaluated', jd.jobId, result.status)
  } catch (e) {
    console.warn('[JobHunter] auto-eval failed', jd.jobId, e)
  }
}

async function saveScrapedListings(listings: ScrapedListing[]): Promise<void> {
  const items: Record<string, ScrapedListing> = {}
  for (const l of listings) items[`listing:${l.jobId}`] = l
  await chrome.storage.local.set(items)
  console.log('[JobHunter] saved', listings.length, 'listings')
}
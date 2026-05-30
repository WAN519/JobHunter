import { loadSettings } from '../shared/settings'
import type {
  ExtensionMessage,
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
  await chrome.storage.local.set({ [`jd:${jd.jobId}`]: jd })
  console.log('[JobHunter] saved JD', jd.jobId)
}

async function saveScrapedListings(listings: ScrapedListing[]): Promise<void> {
  const items: Record<string, ScrapedListing> = {}
  for (const l of listings) items[`listing:${l.jobId}`] = l
  await chrome.storage.local.set(items)
  console.log('[JobHunter] saved', listings.length, 'listings')
}
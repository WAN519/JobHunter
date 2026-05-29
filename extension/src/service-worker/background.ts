import type {
  ExtensionMessage,
  ScrapedJD,
  ScrapedListing,
} from '../shared/types'

// Open the side panel when the user clicks the toolbar action.
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((e) => console.error('[JobHunter] setPanelBehavior failed', e))

chrome.runtime.onInstalled.addListener(() => {
  console.log('[JobHunter] installed')
})

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  if (message?.type === 'JD_DETAIL_SCRAPED') {
    void saveScrapedJd(message.payload).then(() => sendResponse({ ok: true }))
    return true // keep channel open for async sendResponse
  }
  if (message?.type === 'SEARCH_LISTINGS_SCRAPED') {
    void saveScrapedListings(message.payload).then(() => sendResponse({ ok: true }))
    return true
  }
  return false
})

async function saveScrapedJd(jd: ScrapedJD): Promise<void> {
  const key = `jd:${jd.jobId}`
  await chrome.storage.local.set({ [key]: jd })
  console.log('[JobHunter] saved JD', jd.jobId)
}

async function saveScrapedListings(listings: ScrapedListing[]): Promise<void> {
  const items: Record<string, ScrapedListing> = {}
  for (const l of listings) items[`listing:${l.jobId}`] = l
  await chrome.storage.local.set(items)
  console.log('[JobHunter] saved', listings.length, 'listings')
}
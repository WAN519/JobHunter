// Open the side panel when the user clicks the toolbar action.
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((e) => console.error('[JobHunter] setPanelBehavior failed', e))

chrome.runtime.onInstalled.addListener(() => {
  console.log('[JobHunter] installed')
})
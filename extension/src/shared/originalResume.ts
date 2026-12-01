// The user's original .docx, kept so the resume export can swap tailored
// bullets into their real document instead of regenerating from scratch.
// Stored as base64 in chrome.storage.local. Only set when a .docx is uploaded;
// cleared when onboarding via PDF or pasted text (no original to preserve).

const KEY = 'original_resume_docx'

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error)
    reader.onload = () => {
      // reader.result is a data: URL; strip the "data:...;base64," prefix.
      const result = String(reader.result)
      resolve(result.slice(result.indexOf(',') + 1))
    }
    reader.readAsDataURL(file)
  })
}

export async function storeOriginalDocx(file: File): Promise<void> {
  await chrome.storage.local.set({ [KEY]: await fileToBase64(file) })
}

export async function clearOriginalDocx(): Promise<void> {
  await chrome.storage.local.remove(KEY)
}

export async function getOriginalDocx(): Promise<string | undefined> {
  const stored = await chrome.storage.local.get(KEY)
  return stored[KEY] as string | undefined
}
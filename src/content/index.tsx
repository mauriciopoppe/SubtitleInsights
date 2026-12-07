import './polyfills'
import { render } from 'preact'
import { App } from './components/App'
import { store } from './store'
import { Config } from './config'
import { translationManager } from './ai/manager'
import { contentLogger, initLogger } from './logger'
import {
  handleCommand,
  handleSubtitlesCaptured,
  detectPlatform,
  getLastVideoId,
  setLastVideoId
} from './handlers'
import './styles.css'

contentLogger('Content script injected.')

// Initialize logging
Config.get().then(config => {
  initLogger(config)
})

// Subscribe to logging changes
Config.subscribe(config => {
  initLogger(config)
  if (config.isDebugMode) {
    contentLogger('Debug logging enabled')
  }
})

const waitForElement = (selector: string): Promise<HTMLElement> => {
  return new Promise(resolve => {
    const element = document.querySelector(selector)
    if (element) {
      resolve(element as HTMLElement)
      return
    }

    const observer = new MutationObserver(() => {
      const element = document.querySelector(selector)
      if (element) {
        resolve(element as HTMLElement)
        observer.disconnect()
      }
    })

    observer.observe(document.body, {
      childList: true,
      subtree: true
    })
  })
}

chrome.runtime.onMessage.addListener((message, _sender, _sendResponse) => {
  if (message.type === 'SI_COMMAND') {
    handleCommand(message.command)
  }

  if (message.type === 'SI_SUBTITLES_CAPTURED') {
    handleSubtitlesCaptured(message)
  }
})

let isInitializing = false

const cleanup = () => {
  const appRoot = document.getElementById('si-root')
  if (appRoot) {
    render(null, appRoot) // Unmount Preact tree
    appRoot.remove()
  }

  document.getElementById('si-sidebar-root')?.remove()
  document.getElementById('si-overlay-root')?.remove()
  document.getElementById('si-toggle-root')?.remove()
}

const initYouTube = async () => {
  const currentVideoId = new URLSearchParams(window.location.search).get('v')
  const lastVideoId = getLastVideoId()

  // Clear store if video changed
  if (currentVideoId && currentVideoId !== lastVideoId) {
    contentLogger(`Video ID changed (${lastVideoId} -> ${currentVideoId}). Clearing store.`)
    setLastVideoId(currentVideoId)
    store.clear()
    Promise.resolve(translationManager.destroy()).catch(e => {
      contentLogger('ERROR: Failed to destroy AI state on video change:', e)
    })
  }

  // Check if UI already exists and is connected
  const existingRoot = document.getElementById('si-root')
  const existingToggle = document.getElementById('si-toggle-root')
  const existingSidebar = document.getElementById('si-sidebar-root')
  const existingOverlay = document.getElementById('si-overlay-root')

  if (
    existingRoot?.isConnected &&
    existingToggle?.isConnected &&
    existingSidebar?.isConnected &&
    existingOverlay?.isConnected
  ) {
    contentLogger('UI exists and is valid. Skipping re-init.')
    return
  }

  contentLogger('Initializing extension for YouTube watch page...')

  cleanup()

  contentLogger('Waiting for YouTube elements...')
  const [player, video, secondaryInner, rightControls] = await Promise.all([
    waitForElement('#movie_player'),
    waitForElement('video') as Promise<HTMLVideoElement>,
    waitForElement('#secondary-inner'),
    waitForElement('.ytp-right-controls')
  ])
  const subtitlesBtn = document.querySelector('.ytp-subtitles-button')

  const toggleContainer = document.createElement('div')
  toggleContainer.id = 'si-toggle-root'
  toggleContainer.style.display = 'contents'

  if (subtitlesBtn && subtitlesBtn.parentNode) {
    subtitlesBtn.parentNode.insertBefore(toggleContainer, subtitlesBtn)
  } else {
    rightControls.prepend(toggleContainer)
  }

  const sidebarContainer = document.createElement('div')
  sidebarContainer.id = 'si-sidebar-root'
  sidebarContainer.style.marginBottom = '12px'
  sidebarContainer.style.display = 'none'
  secondaryInner.prepend(sidebarContainer)

  const overlayContainer = document.createElement('div')
  overlayContainer.id = 'si-overlay-root'
  overlayContainer.style.display = 'none'
  player.appendChild(overlayContainer)

  // Create Root for App
  const appRoot = document.createElement('div')
  appRoot.id = 'si-root'
  appRoot.style.display = 'none'
  document.body.appendChild(appRoot)

  // Render App with Portals
  render(
    <App
      player={player}
      video={video}
      secondaryInner={secondaryInner}
      sidebarContainer={sidebarContainer}
      overlayContainer={overlayContainer}
      toggleContainer={toggleContainer}
      platform="youtube"
    />,
    appRoot
  )

  contentLogger('App injected for YouTube.')
}

const initStremio = async () => {
  // Check if UI already exists and is connected
  const existingRoot = document.getElementById('si-root')
  const existingToggle = document.getElementById('si-toggle-root')
  const existingSidebar = document.getElementById('si-sidebar-root')
  const existingOverlay = document.getElementById('si-overlay-root')

  if (
    existingRoot?.isConnected &&
    existingToggle?.isConnected &&
    existingSidebar?.isConnected &&
    existingOverlay?.isConnected
  ) {
    contentLogger('UI exists and is valid. Skipping re-init.')
    return
  }

  contentLogger('Initializing extension for Stremio...')

  cleanup()

  contentLogger('Waiting for Stremio video element...')
  const video = (await waitForElement('video')) as HTMLVideoElement

  // Stremio's DOM is dynamic. We look for a container that holds the video and likely the controls.
  // We'll target .route-content as it seems stable and wraps the player.
  let player = video.parentElement as HTMLElement
  const routeContent = video.closest('.route-content') as HTMLElement
  if (routeContent) {
    player = routeContent
  } else {
    // Fallback to player-container if route-content not found
    const playerContainer = video.closest('[class*="player-container"]') as HTMLElement
    if (playerContainer) {
      player = playerContainer
    } else {
      const layer = video.closest('.layer') as HTMLElement
      if (layer) player = layer
    }
  }

  // Look for control bar to inject toggle
  let toggleContainer: HTMLElement | null = null
  const controls = document.querySelector('[class*="control-bar-buttons-menu-container"]') as HTMLElement

  if (controls) {
    toggleContainer = document.createElement('div')
    toggleContainer.id = 'si-toggle-root'
    toggleContainer.style.display = 'flex'
    toggleContainer.style.verticalAlign = 'middle'
    controls.prepend(toggleContainer)
  }

  const sidebarContainer = document.createElement('div')
  sidebarContainer.id = 'si-sidebar-root'
  sidebarContainer.style.display = 'none'
  document.body.appendChild(sidebarContainer)

  const overlayContainer = document.createElement('div')
  overlayContainer.id = 'si-overlay-root'
  overlayContainer.style.display = 'none'
  player.appendChild(overlayContainer)

  // Create Root for App
  const appRoot = document.createElement('div')
  appRoot.id = 'si-root'
  appRoot.style.display = 'none'
  document.body.appendChild(appRoot)

  // Render App with Portals
  render(
    <App
      player={player}
      video={video}
      secondaryInner={document.body} // Stremio doesn't have secondaryInner, we use body as anchor
      sidebarContainer={sidebarContainer}
      overlayContainer={overlayContainer}
      toggleContainer={toggleContainer || undefined}
      platform="stremio"
    />,
    appRoot
  )

  contentLogger('App injected for Stremio.')
}

const init = async () => {
  if (isInitializing) return
  isInitializing = true

  try {
    const platform = detectPlatform()
    if (platform === 'youtube') {
      if (window.location.pathname.startsWith('/watch')) {
        await initYouTube()
      }
    } else if (platform === 'stremio') {
      document.body.classList.add('si-platform-stremio')
      await initStremio()
    }
  } finally {
    isInitializing = false
  }
}

window.addEventListener('yt-navigate-finish', init)
// For Stremio or other SPAs that don't use yt-navigate-finish
if (detectPlatform() === 'stremio') {
  // Stremio might need a different trigger or just run once and handle internal navigation
  // For now, let's just call init()
}

window.addEventListener('beforeunload', () => {
  translationManager.destroy()
  contentLogger('Cleaned up AI sessions on page unload.')
})

init()

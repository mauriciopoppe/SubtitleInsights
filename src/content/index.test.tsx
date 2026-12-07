import { describe, it, expect, beforeEach, vi } from 'vitest'

const { mockReset } = vi.hoisted(() => ({
  mockReset: vi.fn()
}))

vi.mock('./polyfills', () => ({}))
vi.mock('./styles.css', () => ({}))
vi.mock('./components/App', () => ({
  App: () => null
}))
vi.mock('./ai/manager', () => ({
  translationManager: {
    reset: (...args: any[]) => mockReset(...args),
    destroy: vi.fn().mockResolvedValue(undefined)
  }
}))
vi.mock('./config', () => ({
  Config: {
    get: vi.fn().mockResolvedValue({ isEnabled: true, isDebugMode: false, verbosity: 0 }),
    subscribe: vi.fn().mockReturnValue(vi.fn())
  }
}))
vi.mock('./logger', () => ({
  contentLogger: vi.fn(),
  initLogger: vi.fn()
}))

describe('content/index initYouTube', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()

    document.body.innerHTML = `
      <div id="movie_player">
        <video></video>
        <div class="ytp-right-controls">
          <button class="ytp-subtitles-button"></button>
        </div>
      </div>
      <div id="secondary-inner"></div>
    `

    vi.stubGlobal('location', {
      hostname: 'www.youtube.com',
      pathname: '/watch',
      search: '?v=slowInitVideo123'
    })

    vi.stubGlobal('chrome', {
      runtime: {
        onMessage: {
          addListener: vi.fn()
        }
      },
      storage: {
        sync: {
          get: vi.fn(),
          set: vi.fn()
        },
        onChanged: {
          addListener: vi.fn()
        }
      }
    })
  })

  it('should inject the SI toggle button immediately without waiting for AI model initialization', async () => {
    let resolveReset!: () => void
    mockReset.mockImplementation(
      () => new Promise<void>(resolve => { resolveReset = resolve })
    )

    await import('./index')

    // Give microtasks/DOM injection a tick to run
    await new Promise(resolve => setTimeout(resolve, 20))

    // Toggle button container should be injected immediately even while AI reset is still pending
    expect(document.getElementById('si-toggle-root')).not.toBeNull()
    expect(document.getElementById('si-root')).not.toBeNull()

    resolveReset?.()
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AIManager } from './manager'
import { Config } from '../config'

// Mock dependencies that are still global (like Config)
const { mockSubscribe } = vi.hoisted(() => ({
  mockSubscribe: vi.fn().mockReturnValue(vi.fn())
}))

vi.mock('../config', () => ({
  Config: {
    get: vi.fn(),
    subscribe: (...args: any[]) => mockSubscribe(...args)
  }
}))

describe('AIManager', () => {
  let manager: AIManager
  let mockTranslator: any
  let mockInsights: any
  let mockFurigana: any
  let mockStore: any
  let mockVideoController: any

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(Config.get).mockResolvedValue({ isEnabled: true } as any)

    mockTranslator = {
      checkAvailability: vi.fn().mockResolvedValue('available'),
      initialize: vi.fn().mockResolvedValue(true),
      isReady: vi.fn().mockReturnValue(true),
      translate: vi.fn().mockResolvedValue('translation'),
      destroy: vi.fn().mockResolvedValue(undefined)
    }

    mockInsights = {
      checkAvailability: vi.fn().mockResolvedValue('available'),
      initialize: vi.fn().mockResolvedValue(true),
      isReady: vi.fn().mockReturnValue(true),
      explainGrammar: vi.fn().mockResolvedValue('explanation'),
      resetSession: vi.fn().mockResolvedValue(undefined),
      destroy: vi.fn().mockResolvedValue(undefined)
    }

    mockFurigana = {
      checkAvailability: vi.fn().mockResolvedValue('available'),
      initialize: vi.fn().mockResolvedValue(true),
      isReady: vi.fn().mockReturnValue(true),
      generateFurigana: vi.fn().mockResolvedValue([]),
      resetSession: vi.fn().mockResolvedValue(undefined),
      destroy: vi.fn().mockResolvedValue(undefined)
    }

    mockStore = {
      getAllSegments: vi.fn(),
      setAIStatus: vi.fn(),
      setSystemMessage: vi.fn(),
      updateSegmentTranslation: vi.fn(),
      updateSegmentInsights: vi.fn(),
      addChangeListener: vi.fn(),
      sourceLanguage: 'en'
    }

    mockVideoController = {
      targetSegmentIndex: {
        subscribe: vi.fn()
      }
    }

    manager = new AIManager(
      mockTranslator,
      mockInsights,
      mockFurigana,
      mockStore,
      mockVideoController
    )
  })

  it('should perform a hard reset on reset()', async () => {
    mockTranslator.checkAvailability.mockResolvedValue('available')
    mockInsights.checkAvailability.mockResolvedValue('available')
    mockFurigana.checkAvailability.mockResolvedValue('available')

    await manager.reset()

    expect(mockInsights.destroy).toHaveBeenCalled()
    expect(mockTranslator.destroy).toHaveBeenCalled()
    expect(mockFurigana.destroy).toHaveBeenCalled()
    
    expect(mockInsights.initialize).toHaveBeenCalled()
    expect(mockTranslator.initialize).toHaveBeenCalled()
    expect(mockFurigana.initialize).toHaveBeenCalled()
  })

  it('should not trigger prefetch if isEnabled is false', async () => {
    vi.mocked(Config.get).mockResolvedValue({ isEnabled: false } as any)
    mockStore.getAllSegments.mockReturnValue([{ start: 0, end: 1000, text: 'Hello' }])
    mockTranslator.isReady.mockReturnValue(true)

    // Using private method for testing or we could trigger the signal
    await (manager as any).handleSegmentChange(0)

    expect(mockTranslator.translate).not.toHaveBeenCalled()
  })

  it('should trigger prefetch if isEnabled is true', async () => {
    vi.mocked(Config.get).mockResolvedValue({ isEnabled: true, isGrammarEnabled: true } as any)
    mockStore.getAllSegments.mockReturnValue([
      { start: 0, end: 1000, text: 'This is a complex sentence that should trigger insights.' }
    ])
    mockTranslator.isReady.mockReturnValue(true)
    mockInsights.isReady.mockReturnValue(true)

    // Complex sentence detection mock
    vi.mock('./utils', () => ({
      isComplexSentence: () => true
    }))

    await (manager as any).handleSegmentChange(0)

    expect(mockTranslator.translate).toHaveBeenCalled()
  })

  it('should not initialize AI services on reset if isEnabled is false', async () => {
    vi.mocked(Config.get).mockResolvedValue({ isEnabled: false } as any)
    mockTranslator.checkAvailability.mockResolvedValue('available')
    mockInsights.checkAvailability.mockResolvedValue('available')
    mockFurigana.checkAvailability.mockResolvedValue('available')

    await manager.reset()

    expect(mockInsights.destroy).toHaveBeenCalled()
    expect(mockTranslator.destroy).toHaveBeenCalled()
    expect(mockFurigana.destroy).toHaveBeenCalled()
    
    expect(mockInsights.initialize).not.toHaveBeenCalled()
    expect(mockTranslator.initialize).not.toHaveBeenCalled()
    expect(mockFurigana.initialize).not.toHaveBeenCalled()
  })

  it('should destroy AI services when config changes to isEnabled: false', async () => {
    const callback = mockSubscribe.mock.calls[mockSubscribe.mock.calls.length - 1][0]
    expect(callback).toBeDefined()

    await callback({ isEnabled: false })

    expect(mockInsights.destroy).toHaveBeenCalled()
    expect(mockTranslator.destroy).toHaveBeenCalled()
    expect(mockFurigana.destroy).toHaveBeenCalled()
  })

  it('should initialize AI services when config changes to isEnabled: true if segments exist and services not ready', async () => {
    // Make services report not ready initially
    mockTranslator.isReady.mockReturnValue(false)
    mockInsights.isReady.mockReturnValue(false)
    mockFurigana.isReady.mockReturnValue(false)

    // Store has segments
    mockStore.getAllSegments.mockReturnValue([{ text: 'Hello' }])

    // Enable config
    vi.mocked(Config.get).mockResolvedValue({ isEnabled: true } as any)

    const callback = mockSubscribe.mock.calls[mockSubscribe.mock.calls.length - 1][0]
    await callback({ isEnabled: true })

    expect(mockTranslator.initialize).toHaveBeenCalled()
    expect(mockInsights.initialize).toHaveBeenCalled()
    expect(mockFurigana.initialize).toHaveBeenCalled()
  })

  it('should re-initialize translator and insights on re-enable even when furiganaService stays ready', async () => {
    // Simulate real JapaneseFuriganaService: destroy() is a no-op, so isReady() stays true
    mockTranslator.isReady.mockReturnValue(false)
    mockInsights.isReady.mockReturnValue(false)
    mockFurigana.isReady.mockReturnValue(true)

    mockStore.getAllSegments.mockReturnValue([{ start: 0, end: 1000, text: 'Hello world' }])
    vi.mocked(Config.get).mockResolvedValue({ isEnabled: true } as any)

    const callback = mockSubscribe.mock.calls[mockSubscribe.mock.calls.length - 1][0]
    await callback({ isEnabled: false })
    vi.clearAllMocks()

    // After disable, translator & insights are destroyed (not ready), furigana stays ready
    mockTranslator.isReady.mockReturnValue(false)
    mockInsights.isReady.mockReturnValue(false)
    mockFurigana.isReady.mockReturnValue(true)
    vi.mocked(Config.get).mockResolvedValue({ isEnabled: true } as any)

    await callback({ isEnabled: true })

    expect(mockTranslator.initialize).toHaveBeenCalled()
    expect(mockInsights.initialize).toHaveBeenCalled()
    expect(mockVideoController.targetSegmentIndex.subscribe).toHaveBeenCalled()
  })

  it('should initialize AI services when segments arrive after SI was enabled with empty store', async () => {
    // Simulate store with addChangeListener support
    const storeListeners: (() => void)[] = []
    let segments: any[] = []
    mockStore.getAllSegments.mockImplementation(() => segments)
    mockStore.addChangeListener = vi.fn((cb: () => void) => {
      storeListeners.push(cb)
    })

    // Re-create manager with store.subscribe available
    manager = new AIManager(
      mockTranslator,
      mockInsights,
      mockFurigana,
      mockStore,
      mockVideoController
    )

    mockTranslator.isReady.mockReturnValue(false)
    mockInsights.isReady.mockReturnValue(false)
    mockFurigana.isReady.mockReturnValue(false)

    // 1. User enables SI while store is empty
    vi.mocked(Config.get).mockResolvedValue({ isEnabled: true } as any)
    const configCallback = mockSubscribe.mock.calls[mockSubscribe.mock.calls.length - 1][0]
    await configCallback({ isEnabled: true })

    // 2. Segments arrive in the store (e.g. captions captured or SRT uploaded)
    segments = [{ start: 0, end: 1000, text: 'Hello world' }]
    for (const cb of storeListeners) {
      await cb()
    }

    expect(mockTranslator.initialize).toHaveBeenCalled()
    expect(mockInsights.initialize).toHaveBeenCalled()
    expect(mockVideoController.targetSegmentIndex.subscribe).toHaveBeenCalled()
  })
})

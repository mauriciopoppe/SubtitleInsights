import { Fragment } from 'preact'
import { useState, useRef, useEffect } from 'preact/hooks'
import { useSubtitleStore } from '../hooks/useSubtitleStore'
import { useConfig } from '../hooks/useConfig'
import { usePauseOnHover } from '../hooks/usePauseOnHover'
import { renderSegmentedText } from '../render'
import { Config } from '../config'
import snarkdown from 'snarkdown'
import { trimThinkingProcess } from '../ai/utils'
import { videoController } from '../VideoController'

export function OverlayApp() {
  const { segments, systemMessage, sourceLanguage } = useSubtitleStore()
  const config = useConfig()
  const overlayRef = useRef<HTMLDivElement>(null)

  const [isHoveringControls, setIsHoveringControls] = useState(false)

  const handleMouseMove = (e: MouseEvent) => {
    if (overlayRef.current) {
      const rect = overlayRef.current.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top

      // Show controls if mouse is in the left-side vertical strip (50x150)
      // or if we are already hovering the controls (to prevent flickering when moving fast)
      const isInZone = x >= 0 && x <= 50 && y >= 0 && y <= 150
      setIsHoveringControls(isInZone)
    }
  }

  const handleMouseLeave = () => {
    setIsHoveringControls(false)
  }

  const activeIndex = videoController.activeSegmentIndex.value
  const activeSegment = segments[activeIndex]

  const togglePauseOnHover = (e: MouseEvent) => {
    e.stopPropagation()
    Config.update({ isPauseOnHoverEnabled: !config.isPauseOnHoverEnabled })
  }

  const scrollSidebarToActive = (e: MouseEvent) => {
    e.stopPropagation()
    const activeItem = document.querySelector('.si-sidebar-item.active')
    if (activeItem) {
      activeItem.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }

  const replayActiveSegment = (e: MouseEvent) => {
    e.stopPropagation()
    videoController.replayCurrent()
  }

  const toggleBlurTranslation = (e: MouseEvent) => {
    e.stopPropagation()
    Config.update({ isTranslationBlurredInOverlay: !config.isTranslationBlurredInOverlay })
  }

  const toggleFurigana = (e: MouseEvent) => {
    e.stopPropagation()
    Config.update({ isFuriganaVisibleInOverlay: !config.isFuriganaVisibleInOverlay })
  }

  const isJapanese = Boolean(sourceLanguage?.toLowerCase().startsWith('ja'))

  // The overlay is visible if the extension is enabled AND there is actual content to show
  // (either a system message or an active segment with at least one visible field).
  const hasOverlayContent =
    !!systemMessage ||
    (!!activeSegment &&
      (config.isOriginalVisibleInOverlay ||
        config.isTranslationVisibleInOverlay ||
        (!!activeSegment.insights && config.isInsightsVisibleInOverlay)))

  const isVisible = config.isEnabled && hasOverlayContent

  usePauseOnHover(config.isPauseOnHoverEnabled, overlayRef, isVisible)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is typing in an input or textarea
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        return
      }

      const FONT_SIZES = [18, 24, 32, 44]
      const currentIndex = FONT_SIZES.indexOf(config.overlayFontSize)

      if (e.key === '-' || e.key === '_') {
        const nextIndex = Math.max(0, currentIndex === -1 ? 1 : currentIndex - 1)
        const newSize = FONT_SIZES[nextIndex]
        if (newSize !== config.overlayFontSize) {
          Config.update({ overlayFontSize: newSize })
        }
      } else if (e.key === '=' || e.key === '+') {
        const nextIndex = Math.min(FONT_SIZES.length - 1, currentIndex === -1 ? 1 : currentIndex + 1)
        const newSize = FONT_SIZES[nextIndex]
        if (newSize !== config.overlayFontSize) {
          Config.update({ overlayFontSize: newSize })
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [config.overlayFontSize])

  if (!config.isEnabled) return null

  return (
    <div
      id="si-overlay"
      ref={overlayRef}
      style={{
        display: isVisible ? 'flex' : 'none',
        fontSize: `${config.overlayFontSize}px`
      }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <div
        className={`si-overlay-controls ${isHoveringControls ? 'visible' : ''}`}
        onMouseEnter={() => setIsHoveringControls(true)}
      >
        <button
          className={`si-overlay-toggle-pause ${config.isPauseOnHoverEnabled ? 'active' : ''}`}
          onClick={togglePauseOnHover}
          title={config.isPauseOnHoverEnabled ? 'Disable Pause on Hover' : 'Enable Pause on Hover'}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
            <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
          </svg>
        </button>
        <button
          className="si-overlay-scroll-sidebar"
          onClick={scrollSidebarToActive}
          title="Scroll Sidebar to Active Segment"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 8c-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4-1.79-4-4-4zm8.94 3c-.46-4.17-3.77-7.48-7.94-7.94V1h-2v2.06C6.83 3.52 3.52 6.83 3.06 11H1v2h2.06c.46 4.17 3.77 7.48 7.94 7.94V23h2v-2.06c4.17-.46 7.48-3.77 7.94-7.94H23v-2h-2.06zM12 19c-3.87 0-7-3.13-7-7s3.13-7 7-7 7 3.13 7 7-3.13 7-7 7z" />
          </svg>
        </button>
        <button className="si-overlay-replay-segment" onClick={replayActiveSegment} title="Replay Segment">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z" />
          </svg>
        </button>
        <button
          className={`si-overlay-toggle-blur ${config.isTranslationBlurredInOverlay ? 'active' : ''}`}
          onClick={toggleBlurTranslation}
          title={config.isTranslationBlurredInOverlay ? 'Disable Blur Translation' : 'Blur Translation'}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
            {config.isTranslationBlurredInOverlay ? (
              <path d="M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92c1.51-1.26 2.7-2.89 3.43-4.75-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7zM2 4.27l2.28 2.28.46.46A11.804 11.804 0 0 0 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27zM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65 0 1.66 1.34 3 3 3 .22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53-2.76 0-5-2.24-5-5 0-.79.2-1.53.53-2.2zm4.31-.78 3.15 3.15.02-.16c0-1.66-1.34-3-3-3l-.17.01z" />
            ) : (
              <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" />
            )}
          </svg>
        </button>
        {isJapanese && (
          <button
            className={`si-overlay-toggle-furigana ${config.isFuriganaVisibleInOverlay ? 'active' : ''}`}
            onClick={toggleFurigana}
            title={config.isFuriganaVisibleInOverlay ? 'Hide Furigana' : 'Show Furigana'}
          >
            <span className="si-overlay-icon-text">ふ</span>
          </button>
        )}
      </div>

      {systemMessage && (
        <div className="si-system-message" style={{ display: 'block' }}>
          {systemMessage}
        </div>
      )}

      {activeSegment && !systemMessage && (
        <Fragment>
          {/* 1em is explicitly used because stremio has a default 1rem setting for all elements. */}
          {config.isOriginalVisibleInOverlay && (
            <div className="si-original">
              {activeSegment.segmentedData && config.isFuriganaVisibleInOverlay ? (
                <span
                  dangerouslySetInnerHTML={{
                    __html: renderSegmentedText(activeSegment.segmentedData)
                  }}
                />
              ) : (
                activeSegment.text
              )}
            </div>
          )}

          {config.isTranslationVisibleInOverlay && (
            <div className={`si-translation${config.isTranslationBlurredInOverlay ? ' blurred' : ''}`}>
              {activeSegment.translation || ''}
            </div>
          )}

          {activeSegment.insights && config.isInsightsVisibleInOverlay && (
            <div
              className="si-insights"
              dangerouslySetInnerHTML={{
                __html: snarkdown(trimThinkingProcess(activeSegment.insights, activeSegment.text))
              }}
            />
          )}
        </Fragment>
      )}
    </div>
  )
}

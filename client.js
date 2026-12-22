/**
 * Approval chime: a Client-only plugin that plays a short two-note chime when a
 * new pending interaction (approval, question, or plan review) appears, or
 * when the assistant finishes a turn and it is the user's turn to respond.
 */
window.__ModuleLoader__.load({
  id: 'dsh-confirmation-chime',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'approvalChime'

    /** Copy for the Settings row, registered as a Client locale namespace. */
    const messages = {
      zh: {
        title: '确认提示音',
        description: '审批、提问或方案确认卡片出现时，或助手回复结束、轮到你时，播放两音提示音。',
        preview: '试听',
        previewLabel: '试听确认提示音',
        played: '已播放提示音',
        failed: '无法播放提示音',
      },
      en: {
        title: 'Confirmation chime',
        description: 'Plays a two-note chime when an approval, question, or plan review card appears, or when a reply ends and it is your turn.',
        preview: 'Play sample',
        previewLabel: 'Play a sample of the confirmation chime',
        played: 'Sample chime played',
        failed: 'Could not play the chime',
      },
    }

    /** One AudioContext per plugin activation; created lazily on first use. */
    let audioContext

    function getAudioContext() {
      if (audioContext === undefined) {
        const AudioCtor = window.AudioContext ?? window.webkitAudioContext
        if (AudioCtor === undefined) return undefined
        audioContext = new AudioCtor()
      }
      return audioContext
    }

    /** Schedule the two sine notes on the running AudioContext; false when it cannot sound. */
    function scheduleNotes(context) {
      if (context.state !== 'running') return false
      const startAt = context.currentTime + 0.02
      const notes = [
        [880, 0, 0.12],
        [1174.66, 0.14, 0.22],
      ]
      try {
        for (const [frequency, offset, duration] of notes) {
          const oscillator = context.createOscillator()
          const gain = context.createGain()
          oscillator.type = 'sine'
          oscillator.frequency.setValueAtTime(frequency, startAt + offset)
          gain.gain.setValueAtTime(0.0001, startAt + offset)
          gain.gain.exponentialRampToValueAtTime(0.2, startAt + offset + 0.015)
          gain.gain.exponentialRampToValueAtTime(0.0001, startAt + offset + duration)
          oscillator.connect(gain)
          gain.connect(context.destination)
          oscillator.start(startAt + offset)
          oscillator.stop(startAt + offset + duration + 0.05)
        }
        return true
      } catch (error) {
        console.error('[approval-chime] could not schedule chime', error)
        return false
      }
    }

    /** Play the chime now, resuming the AudioContext first when necessary; resolves to whether it was scheduled. */
    function playChime() {
      try {
        const context = getAudioContext()
        if (context === undefined) return Promise.resolve(false)
        if (context.state === 'running') return Promise.resolve(scheduleNotes(context))
        const resumed = context.resume()
        if (resumed !== undefined && typeof resumed.then === 'function') {
          return Promise.resolve(resumed).then(
            () => scheduleNotes(context),
            () => false,
          )
        }
        return Promise.resolve(scheduleNotes(context))
      } catch (error) {
        console.error('[approval-chime] could not play chime', error)
        return Promise.resolve(false)
      }
    }

    /** Let the next user gesture unlock audio playback for later requests. */
    function warmAudio() {
      try {
        const context = getAudioContext()
        if (context !== undefined && context.state === 'suspended') {
          const resumed = context.resume()
          if (resumed !== undefined && typeof resumed.catch === 'function') resumed.catch(() => {})
        }
      } catch {
        // Autoplay refusal is harmless: the next attempt can retry.
      }
    }

    const ROW_CSS = [
      '.dsh-approval-chime-row { display: flex; align-items: center; gap: 8px; padding: 16px 0; border-bottom: 0.5px solid var(--dsw-alias-border-l2); }',
      '.dsh-approval-chime-row-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; padding-right: 48px; }',
      '.dsh-approval-chime-title { font-size: 14px; font-weight: 400; line-height: 22px; color: var(--dsw-alias-label-primary); }',
      '.dsh-approval-chime-description { font-size: 12px; font-weight: 400; line-height: 18px; color: var(--dsw-alias-label-tertiary); }',
      '.dsh-approval-chime-button { display: inline-flex; align-items: center; justify-content: center; height: 36px; padding: 0 14px; border: none; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-module-platform); font: inherit; font-size: 14px; line-height: 22px; color: var(--dsw-alias-label-primary); cursor: pointer; white-space: nowrap; }',
      '@media (hover: hover) { .dsh-approval-chime-button:hover { background: var(--dsw-alias-interactive-bg-hover); } }',
      '@media (max-width: 767px) { .dsh-approval-chime-row-text { padding-right: 16px; } }',
      '.dsh-approval-chime-status { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); clip-path: inset(50%); white-space: nowrap; border: 0; }',
    ].join('\n')

    /** Settings → General → Notifications row with a sample button. */
    function SettingsRow({ t }) {
      const [status, setStatus] = React.useState(null)
      const preview = () => {
        setStatus(null)
        void playChime().then(played => setStatus(played ? 'played' : 'failed'))
      }
      return h(
        'div',
        { className: 'dsh-approval-chime-row' },
        h('style', null, ROW_CSS),
        h(
          'div',
          { className: 'dsh-approval-chime-row-text' },
          h('div', { className: 'dsh-approval-chime-title' }, t('title')),
          h('div', { className: 'dsh-approval-chime-description' }, t('description')),
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'dsh-approval-chime-button',
            'aria-label': t('previewLabel'),
            onClick: preview,
          },
          t('preview'),
        ),
        h(
          'span',
          {
            role: 'status',
            'aria-live': 'polite',
            'aria-atomic': 'true',
            className: 'dsh-approval-chime-status',
          },
          status === null ? '' : t(status),
        ),
      )
    }

    return {
      inject: ['uiSession', 'slots', 'locale', 'uiSession.sessionStatus'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, messages), 'approval-chime: dictionaries')

        ctx.slots.inject('settings.general.group.notifications.item', () => ctx.slots.register({
          name: 'settings.general.group.notifications.item',
          id: 'approval-chime',
          order: 10,
          locale: NS,
        }, SettingsRow))

        ctx.effect(() => {
          const unlock = () => { warmAudio() }
          window.addEventListener('pointerdown', unlock, true)
          window.addEventListener('keydown', unlock, true)
          return () => {
            window.removeEventListener('pointerdown', unlock, true)
            window.removeEventListener('keydown', unlock, true)
          }
        }, 'approval-chime: audio unlock')

        ctx.effect(() => {
          /** Keys seen in the previous snapshot; `null` marks the baseline read. */
          let previousKeys = null
          const onPendingChange = () => {
            const pending = ctx.uiSession.pendingInteractions.getSnapshot()
            const nextKeys = new Set()
            for (const interaction of pending.values()) nextKeys.add(interaction.key)
            if (previousKeys !== null) {
              let isNew = false
              for (const key of nextKeys) {
                if (!previousKeys.has(key)) {
                  isNew = true
                  break
                }
              }
              if (isNew) {
                void playChime()
              }
            }
            previousKeys = nextKeys
          }
          const unsubscribe = ctx.uiSession.pendingInteractions.subscribe(onPendingChange)
          onPendingChange()
          return () => {
            unsubscribe()
            const context = audioContext
            audioContext = undefined
            if (context !== undefined && context.state !== 'closed') {
              try {
                const closing = context.close()
                if (closing !== undefined && typeof closing.catch === 'function') closing.catch(() => {})
              } catch {
                // The context is already unusable; nothing else to release.
              }
            }
          }
        }, 'approval-chime: pending interactions')

        ctx.effect(() => {
          /** Running state from the previous snapshot; `null` marks the baseline read. */
          let previousRunning = null
          const onStatusChange = () => {
            const statuses = ctx.uiSession.sessionStatus.getSnapshot()
            if (previousRunning !== null) {
              let ended = false
              for (const [sessionId, status] of statuses) {
                if (previousRunning.get(sessionId) === true
                  && status.running === false
                  && status.pendingInteraction === undefined) {
                  ended = true
                  break
                }
              }
              if (ended) void playChime()
            }
            previousRunning = new Map()
            for (const [sessionId, status] of statuses) {
              previousRunning.set(sessionId, status.running)
            }
          }
          const unsubscribe = ctx.uiSession.sessionStatus.subscribe(onStatusChange)
          onStatusChange()
          return unsubscribe
        }, 'approval-chime: turn end')
      },
    }
  },
})

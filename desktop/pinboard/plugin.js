/**
 * Pinboard 置顶板 —— 桌面板 (v0.3.1)
 *
 * 关键修复：新建的条目先存在本地 drafts，只有写了内容才发给后端。
 * 服务端轮询拿到的数据永远不许冲掉本地草稿，也不会打断正在输入的文本框。
 */
import { host, useValue } from '@hermes/plugin-sdk'
import { useCallback, useEffect, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const ID = 'pinboard'
const EMPTY = {
  version: 3,
  pins: [],
  settings: { max_chars: 800, default_scope: 'session', reminder_enabled: true },
  active_ids: [],
  session: {},
  last_seen: {},
  recent: []
}

function parse(r) {
  if (!r) return null
  if (typeof r === 'string') {
    try {
      return JSON.parse(r)
    } catch {
      return null
    }
  }
  return r
}

function newId() {
  return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
}

function hhmmss(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return String(iso).slice(-8)
  const p = n => String(n).padStart(2, '0')
  return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds())
}

function belongs(pin, sid) {
  if (pin.scope === 'all') return true
  if (!sid) return false
  const s = String(sid)
  return (pin.sessions || []).some(c => c && (c === s || c.includes(s) || s.includes(c)))
}

const dim = { color: 'var(--ui-text-quaternary)' }
const mid = { color: 'var(--ui-text-secondary)' }

export default {
  id: ID,
  name: 'Pinboard 置顶板',

  register(ctx) {
    function Badge({ text, tone }) {
      const hot = tone === 'on' || tone === 'warn'
      return jsx('span', {
        className: 'text-[0.5625rem] px-1 py-[1px] rounded whitespace-nowrap shrink-0',
        style: {
          color: hot ? 'var(--ui-accent)' : 'var(--ui-text-quaternary)',
          border: '1px solid ' + (hot ? 'var(--ui-accent)' : 'var(--ui-stroke-secondary)')
        },
        children: text
      })
    }

    function Pane() {
      const sid = useValue(host.state.focusedSessionId)
      const sidStored = useValue(host.state.focusedStoredSessionId)
      const bindIds = Array.from(new Set([sid, sidStored].filter(Boolean)))
      const [state, setState] = useState(EMPTY)
      const [drafts, setDrafts] = useState([])
      const [err, setErr] = useState(null)
      const [dirty, setDirty] = useState(false)
      const [savedAt, setSavedAt] = useState(0)
      const [showOthers, setShowOthers] = useState(false)
      const dirtyRef = useRef(false)
      const typingRef = useRef(false)
      const savedAtRef = useRef(0)
      const loadedSidRef = useRef('')
      const timer = useRef(null)

      const q = sid ? '?session_id=' + encodeURIComponent(sid) : ''

      const load = useCallback(async () => {
        try {
          const next = parse(await ctx.rest('/pins' + q))
          if (!next || !Array.isArray(next.pins)) return
          setErr(null)
          setState(prev => {
            const sidKey = String(sid || '')
            const sidChanged = loadedSidRef.current !== sidKey
            // 换了会话就直接以服务端为准；否则正在输入 / 有未保存改动 / 刚保存完 3 秒内不碰列表
            const justSaved = Date.now() - savedAtRef.current < 3000
            if (!sidChanged && (dirtyRef.current || typingRef.current || justSaved)) {
              return {
                ...prev,
                session: next.session,
                last_seen: next.last_seen,
                active_ids: next.active_ids,
                injected_chars: next.injected_chars
              }
            }
            loadedSidRef.current = sidKey
            return next
          })
        } catch (e) {
          setErr(String(e && e.message ? e.message : e))
        }
      }, [q])

      useEffect(() => {
        typingRef.current = false
        dirtyRef.current = false
        setDirty(false)
        setDrafts([])
        load()
        const t = setInterval(load, 15000)
        return () => clearInterval(t)
      }, [load])

      // 已保存的 pins + 本地草稿
      const allPins = [...(state.pins || []), ...drafts]

      // 保存前的兜底：本会话作用域但没登记会话的条目，绑到当前会话，否则它永远不会生效
      const heal = pinsIn =>
        (pinsIn || []).map(p =>
          p.scope === 'session' && !(p.sessions || []).length && bindIds.length
            ? { ...p, sessions: bindIds }
            : p
        )

      const persist = useCallback(
        async pinsToSave => {
          try {
            const body = { version: 3, pins: heal(pinsToSave), settings: state.settings, session_id: sid }
            const next = parse(await ctx.rest('/pins' + q, { method: 'POST', body }))
            if (next && Array.isArray(next.pins)) {
              setState(next)
              // 服务端已收下的草稿从 drafts 移除；没写内容的留在本地继续当草稿
              setDrafts(prev => prev.filter(d => !(d.text || '').trim() && !next.pins.some(p => p.id === d.id)))
            }
            setErr(null)
            savedAtRef.current = Date.now()
            setSavedAt(savedAtRef.current)
            dirtyRef.current = false
            setDirty(false)
          } catch (e) {
            setErr(String(e && e.message ? e.message : e))
            dirtyRef.current = false
            setDirty(false)
          }
        },
        [q, sid, state.settings]
      )

      // 只在点「保存」时才落盘；平时改动只标记为未保存
      const markDirty = () => {
        dirtyRef.current = true
        setDirty(true)
      }

      // 结构性动作（删除/勾选/切作用域）立刻落盘，不等「保存」
      const persistNow = pinsIn => {
        const ready = drafts.filter(d => (d.text || '').trim())
        const merged = [...(pinsIn || []), ...ready]
        setState(prev => ({ ...prev, pins: merged }))
        dirtyRef.current = true
        setDirty(true)
        persist(merged)
      }

      const patchPin = (id, fields) => {
        if (drafts.some(d => d.id === id)) {
          setDrafts(prev => prev.map(d => (d.id === id ? { ...d, ...fields } : d)))
          markDirty()
          return
        }
        const nextPins = (state.pins || []).map(p => (p.id === id ? { ...p, ...fields } : p))
        const structural = Object.keys(fields).some(k => k === 'enabled' || k === 'scope' || k === 'sessions')
        if (structural) {
          persistNow(nextPins)
        } else {
          setState(prev => ({ ...prev, pins: nextPins }))
          markDirty()
        }
      }

      const addPin = () => {
        setDrafts(prev => [
          ...prev,
          {
            id: newId(),
            title: '新的钉住',
            text: '',
            enabled: true,
            persist: true,
            scope: 'session',
            sessions: bindIds,
            created: new Date().toISOString(),
            updated: new Date().toISOString()
          }
        ])
      }

      const removePin = id => {
        if (drafts.some(d => d.id === id)) {
          setDrafts(prev => prev.filter(d => d.id !== id))
          return
        }
        const nextPins = (state.pins || []).filter(p => p.id !== id)
        persistNow(nextPins)
      }


      const saveNow = async () => {
        if (timer.current) clearTimeout(timer.current)
        const ready = drafts.filter(d => (d.text || '').trim())
        const keep = drafts.filter(d => !(d.text || '').trim())
        const merged = [...(state.pins || []), ...ready]
        setDrafts(keep)
        setState(prev => ({ ...prev, pins: merged }))
        dirtyRef.current = true
        setDirty(true)
        await persist(merged)
      }

      const toggleScope = pin => {
        if (pin.scope === 'all') return patchPin(pin.id, { scope: 'session', sessions: bindIds })
        if (!belongs(pin, sid)) return patchPin(pin.id, { sessions: bindIds })
        return patchPin(pin.id, { scope: 'all', sessions: [] })
      }

      const reinject = async () => {
        try {
          const next = parse(await ctx.rest('/reinject' + q, { method: 'POST' }))
          if (next && Array.isArray(next.pins)) setState(next)
          host.notify({ kind: 'info', message: '下一轮会重贴全文' })
        } catch (e) {
          setErr(String(e && e.message ? e.message : e))
        }
      }

      const s = state.session || {}
      const active = allPins.filter(p => p.enabled && (p.text || '').trim() && belongs(p, sid))
      const mineRows = allPins.filter(p => belongs(p, sid) || p.scope === 'all')
      const otherRows = allPins.filter(p => !(belongs(p, sid) || p.scope === 'all'))
      const budget = (state.settings && state.settings.max_chars) || 800
      const savedCount = (state.pins || []).length

      let statusText
      let statusTone
      const withText = allPins.filter(p => (p.text || '').trim())
      if (active.length === 0) {
        if (allPins.length === 0) {
          statusText = '本会话没有生效的钉住内容'
          statusTone = 'off'
        } else if (withText.length === 0) {
          statusText = '有 ' + allPins.length + ' 条还没写内容，写了才算生效'
          statusTone = 'warn'
        } else {
          statusText = '有 ' + withText.length + ' 条，但都没绑到本会话（点「本会话」按钮绑定）'
          statusTone = 'warn'
        }
      } else if (s.needs_reinject) {
        statusText = '压缩过 · 下一轮会重贴全文'
        statusTone = 'warn'
      } else if (!s.injected_once || s.pending_full) {
        statusText = s.content_changed
          ? '内容刚改过 · 你发下一句话时重贴全文'
          : '还没注入过 · 你发下一句话时贴入'
        statusTone = 'warn'
      } else {
        statusText =
          '已生效 · ' + hhmmss(s.last_full_at) + ' 贴了全文(' + (s.last_full_chars || 0) + ' 字), 之后每轮带一句提醒'
        statusTone = 'on'
      }

      const header = jsxs('div', {
        className: 'flex items-center gap-2 px-3 py-1.5 shrink-0 flex-wrap',
        style: { borderBottom: '1px solid var(--ui-stroke-secondary)' },
        children: [
          jsx('div', {
            className: 'text-[0.8125rem] font-semibold',
            style: { color: 'var(--ui-text-primary)' },
            children: '置顶板'
          }),
          jsx(Badge, { text: statusText, tone: statusTone }),
          jsx('div', { className: 'text-[0.625rem]', style: dim, children: active.length + '/' + allPins.length + ' 条 · 全文 ' + (state.injected_chars || 0) + '/' + budget + ' 字' }),
          jsx('div', {
            className: 'text-[0.625rem]',
            style: dim,
            title: '当前会话 id（与 hook.log 的 session= 对账用）',
            children: '会话 …' + (sid ? String(sid).slice(-8) : '未知')
          }),
          jsx('div', { className: 'flex-1' }),
          jsx('button', {
            type: 'button',
            className: 'text-[0.6875rem] px-2 py-0.5 rounded whitespace-nowrap',
            style: {
              color: dirty ? 'var(--ui-accent)' : 'var(--ui-text-quaternary)',
              border: '1px solid ' + (dirty ? 'var(--ui-accent)' : 'var(--ui-stroke-secondary)')
            },
            onClick: saveNow,
            title: '改动只存在面板里，点这里才写进板子',
            children: dirty ? '保存 ●' : (savedAt ? '已保存 ' + hhmmss(savedAt) : '保存')
          }),
          jsx('button', {
            type: 'button',
            className: 'text-[0.6875rem] px-2 py-0.5 rounded hover:bg-(--chrome-action-hover)',
            style: mid,
            onClick: reinject,
            title: '改完 pin 想立刻进上下文，点这个（下一轮重贴全文）',
            children: '立即重贴'
          }),
          jsx('button', {
            type: 'button',
            className: 'text-[0.6875rem] px-2 py-0.5 rounded hover:bg-(--chrome-action-hover)',
            style: { color: 'var(--ui-accent)' },
            onClick: addPin,
            children: '＋ 钉一条'
          })
        ]
      })

      const renderRow = pin => {
        const isDraft = drafts.some(d => d.id === pin.id)
        const hasText = !!(pin.text || '').trim()
        const isActive = pin.enabled && hasText && belongs(pin, sid)
        const seen = (state.last_seen || {})[pin.id]
        let badge
        if (!hasText) badge = jsx(Badge, { text: '未填写', tone: 'warn' })
        else if (!pin.enabled) badge = jsx(Badge, { text: '已关闭', tone: 'off' })
        else if (!belongs(pin, sid)) badge = jsx(Badge, { text: pin.scope === 'all' ? '别的会话' : '未绑本会话', tone: 'warn' })
        else if (s.pending_full) badge = jsx(Badge, { text: '待注入', tone: 'warn' })
        else if (seen) badge = jsx(Badge, { text: '已注入 ' + hhmmss(seen.at), tone: 'on' })
        else badge = jsx(Badge, { text: '待注入', tone: 'warn' })

        return jsxs(
          'div',
          {
            className: 'flex',
            style: { borderBottom: '1px solid var(--ui-stroke-secondary)' },
            children: [
              jsx('div', {
                style: { width: '3px', flexShrink: 0, background: isActive ? 'var(--ui-accent)' : 'transparent' }
              }),
              jsxs('div', {
                className: 'flex-1 px-2.5 py-1.5',
                children: [
                  jsxs('div', {
                    className: 'flex items-center gap-2',
                    children: [
                      jsx('input', {
                        type: 'checkbox',
                        checked: !!pin.enabled,
                        onChange: e => patchPin(pin.id, { enabled: e.target.checked }),
                        style: { accentColor: 'var(--ui-accent)' }
                      }),
                      jsx('input', {
                        value: pin.title,
                        onChange: e => patchPin(pin.id, { title: e.target.value }),
                        onFocus: () => {
                          typingRef.current = true
                        },
                        onBlur: () => {
                          typingRef.current = false
                        },
                        className: 'min-w-0 flex-1 bg-transparent outline-none text-[0.75rem] font-medium',
                        style: { color: pin.enabled ? 'var(--ui-text-primary)' : 'var(--ui-text-quaternary)' }
                      }),
                      badge,
                      jsx('button', {
                        type: 'button',
                        className: 'text-[0.5625rem] px-1.5 py-0.5 rounded hover:bg-(--chrome-action-hover) whitespace-nowrap',
                        style: { color: 'var(--ui-text-tertiary)', border: '1px solid var(--ui-stroke-secondary)' },
                        onClick: () => toggleScope(pin),
                        title: pin.scope === 'all' ? '所有会话都注入。点一下改成只在本会话' : '只在本会话注入。点一下改成所有会话',
                        children:
                          pin.scope === 'all'
                            ? '全部会话'
                            : belongs(pin, sid)
                              ? '本会话'
                              : '绑到本会话'
                      }),
                      jsx('button', {
                        type: 'button',
                        className: 'text-[0.6875rem] px-1 rounded hover:bg-(--chrome-action-hover)',
                        style: dim,
                        onClick: () => removePin(pin.id),
                        title: '删掉这条',
                        children: '✕'
                      })
                    ]
                  }),
                  jsx('textarea', {
                    value: pin.text,
                    placeholder: '写你要守住的内容：现在以什么为准、不要转到哪里去（写完点保存）',
                    onChange: e => patchPin(pin.id, { text: e.target.value }),
                    onFocus: () => {
                      typingRef.current = true
                    },
                    onBlur: () => {
                      typingRef.current = false
                    },
                    rows: 2,
                    spellCheck: false,
                    className: 'mt-1 w-full resize-y bg-transparent outline-none text-[0.75rem] leading-snug',
                    style: { color: pin.enabled ? 'var(--ui-text-secondary)' : 'var(--ui-text-quaternary)' }
                  })
                ]
              })
            ]
          },
          pin.id
        )
      }

      const rows = mineRows.map(pin => renderRow(pin))

      const otherBar = otherRows.length
        ? jsxs('button', {
            type: 'button',
            className: 'w-full text-left px-3 py-1.5 text-[0.625rem] hover:bg-(--chrome-action-hover)',
            style: dim,
            onClick: () => setShowOthers(v => !v),
            children: [
              showOthers ? '▾ 隐藏 ' : '▸ 另有 ',
              showOthers ? '' : otherRows.length + ' 条属于别的会话',
              showOthers ? otherRows.length + ' 条属于别的会话' : ''
            ]
          })
        : null

      const empty = jsxs('div', {
        className: 'px-3 py-3 text-[0.75rem] flex flex-col gap-1',
        style: dim,
        children: [
          jsx('div', { style: { color: 'var(--ui-text-secondary)' }, children: '板子是空的。' }),
          jsx('div', { children: '点右上「＋ 钉一条」，把此刻要守住的那句写进去。' }),
          jsx('div', { children: '写完点「保存」；之后你发下一句话时它会贴进上下文，再往后每轮带一句极短提醒。' })
        ]
      })

      return jsxs('div', {
        className: 'flex h-full flex-col overflow-hidden',
        style: { borderLeft: '3px solid var(--ui-accent)' },
        children: [
          header,
          err ? jsx('div', { className: 'px-3 py-1 text-[0.6875rem]', style: { color: 'var(--ui-accent)' }, children: '接口出错：' + err }) : null,
          jsx('div', {
            className: 'flex-1 overflow-auto',
            style: { scrollbarWidth: 'thin' },
            children:
              allPins.length === 0
                ? empty
                : jsxs('div', {
                    children: [
                      mineRows.length === 0
                        ? jsx('div', { className: 'px-3 py-2 text-[0.6875rem]', style: dim, children: '本会话没有钉住的内容。' })
                        : null,
                      jsx('div', { children: rows }),
                      otherBar,
                      showOthers ? jsx('div', { style: { opacity: 0.65 }, children: otherRows.map(pin => renderRow(pin)) }) : null
                    ]
                  })
          })
        ]
      })
    }

    ctx.register({
      id: 'pane',
      area: 'panes',
      title: '置顶板',
      data: { placement: 'top', dock: { pane: 'workspace', pos: 'top' }, height: '210px' },
      render: () => jsx(Pane, {})
    })
  }
}

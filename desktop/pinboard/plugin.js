/**
 * Pinboard 置顶板 —— 桌面板
 * 钉在对话区顶部：一直看得见，改这里下一轮就生效。
 * 作用域：每条 pin 可选「本会话」或「全部会话」。
 */
import { host, useValue } from '@hermes/plugin-sdk'
import { useCallback, useEffect, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const ID = 'pinboard'
const EMPTY = {
  version: 2,
  pins: [],
  settings: { max_chars: 800, default_scope: 'session' },
  active_ids: [],
  injected_chars: 0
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

function shortSid(sid) {
  if (!sid) return '—'
  const s = String(sid)
  return s.length > 14 ? '…' + s.slice(-12) : s
}

// 与后端 applies_to_session 同一套规则：全等，或一个包含另一个
function belongs(pin, sid) {
  if (pin.scope === 'all') return true
  if (!sid) return false
  const s = String(sid)
  return (pin.sessions || []).some(c => c && (c === s || c.includes(s) || s.includes(c)))
}

export default {
  id: ID,
  name: 'Pinboard 置顶板',

  register(ctx) {
    function Pane() {
      const sid = useValue(host.state.focusedSessionId)
      const [state, setState] = useState(EMPTY)
      const [err, setErr] = useState(null)
      const [dirty, setDirty] = useState(false)
      const timer = useRef(null)

      const q = sid ? '?session_id=' + encodeURIComponent(sid) : ''

      const load = useCallback(async () => {
        try {
          const next = parse(await ctx.rest('/pins' + q))
          if (next && Array.isArray(next.pins)) {
            setState(next)
            setErr(null)
          }
        } catch (e) {
          setErr(String(e && e.message ? e.message : e))
        }
      }, [q])

      useEffect(() => {
        load()
        const t = setInterval(load, 15000)
        return () => clearInterval(t)
      }, [load])

      const flush = useCallback(
        async patch => {
          try {
            const next = parse(
              await ctx.rest('/pins' + q, { method: 'POST', body: patch })
            )
            if (next && Array.isArray(next.pins)) setState(next)
            setErr(null)
            setDirty(false)
          } catch (e) {
            setErr(String(e && e.message ? e.message : e))
          }
        },
        [q]
      )

      const schedule = useCallback(
        next => {
          setState(prev => ({ ...prev, ...next }))
          setDirty(true)
          if (timer.current) clearTimeout(timer.current)
          timer.current = setTimeout(() => flush(next), 600)
        },
        [flush]
      )

      const push = pins => {
        schedule({
          version: 2,
          pins,
          settings: state.settings,
          session_id: sid
        })
      }

      const patchPin = (id, fields) => {
        push(state.pins.map(p => (p.id === id ? { ...p, ...fields } : p)))
      }

      const addPin = () => {
        push([
          ...state.pins,
          {
            id: newId(),
            title: '新的钉住',
            text: '（写你要守住的内容：现在以什么为准、不要转到哪里去）',
            enabled: true,
            scope: 'session',
            sessions: sid ? [sid] : [],
            created: new Date().toISOString(),
            updated: new Date().toISOString()
          }
        ])
      }

      const removePin = id => push(state.pins.filter(p => p.id !== id))

      const toggleScope = pin => {
        if (pin.scope === 'all') {
          patchPin(pin.id, { scope: 'session', sessions: sid ? [sid] : [] })
        } else {
          patchPin(pin.id, { scope: 'all', sessions: [] })
        }
      }

      const enabled = state.pins.filter(p => p.enabled)
      const active = enabled.filter(p => belongs(p, sid))
      const used = state.injected_chars || 0
      const budget = (state.settings && state.settings.max_chars) || 800

      const header = jsxs('div', {
        className: 'flex items-center gap-2 px-3 py-1.5 shrink-0 flex-wrap',
        style: { borderBottom: '1px solid var(--ui-stroke-secondary)' },
        children: [
          jsx('div', {
            className: 'text-[0.75rem] font-medium',
            style: { color: 'var(--ui-text-secondary)' },
            children: '置顶板'
          }),
          jsx('div', {
            className: 'text-[0.6875rem]',
            style: { color: 'var(--ui-text-quaternary)' },
            children: `本会话生效 ${active.length} 条 · 每轮注入 ${used} / ${budget} 字 · 会话 ${shortSid(sid)}`
          }),
          used > budget
            ? jsx('div', {
                className: 'text-[0.6875rem]',
                style: { color: 'var(--ui-accent)' },
                children: '超预算，末尾会被截断'
              })
            : null,
          dirty
            ? jsx('div', {
                className: 'text-[0.6875rem]',
                style: { color: 'var(--ui-text-quaternary)' },
                children: '保存中…'
              })
            : null,
          jsx('div', { className: 'flex-1' }),
          jsx('button', {
            type: 'button',
            className: 'text-[0.6875rem] px-2 py-0.5 rounded hover:bg-(--chrome-action-hover)',
            style: { color: 'var(--ui-text-secondary)' },
            onClick: addPin,
            children: '＋ 钉一条'
          })
        ]
      })

      const rows = state.pins.map(pin =>
        jsxs(
          'div',
          {
            className: 'px-3 py-1.5',
            style: { borderBottom: '1px solid var(--ui-stroke-secondary)' },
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
                    className: 'flex-1 bg-transparent outline-none text-[0.75rem] font-medium',
                    style: {
                      color: pin.enabled ? 'var(--ui-text-primary)' : 'var(--ui-text-quaternary)'
                    }
                  }),
                  jsx('button', {
                    type: 'button',
                    className:
                      'text-[0.625rem] px-1.5 py-0.5 rounded hover:bg-(--chrome-action-hover)',
                    style: {
                      color: belongs(pin, sid)
                        ? 'var(--ui-text-tertiary)'
                        : 'var(--ui-text-quaternary)',
                      border: '1px solid var(--ui-stroke-secondary)'
                    },
                    onClick: () => toggleScope(pin),
                    title:
                      pin.scope === 'all'
                        ? '当前：所有会话都注入。点一下改成只在本会话'
                        : '当前：只在本会话注入。点一下改成所有会话',
                    children: pin.scope === 'all' ? '全部会话' : '本会话'
                  }),
                  jsx('button', {
                    type: 'button',
                    className: 'text-[0.6875rem] px-1.5 rounded hover:bg-(--chrome-action-hover)',
                    style: { color: 'var(--ui-text-quaternary)' },
                    onClick: () => removePin(pin.id),
                    title: '删掉这条',
                    children: '✕'
                  })
                ]
              }),
              jsx('textarea', {
                value: pin.text,
                onChange: e => patchPin(pin.id, { text: e.target.value }),
                rows: 2,
                spellCheck: false,
                className:
                  'mt-1 w-full resize-y bg-transparent outline-none text-[0.75rem] leading-snug',
                style: {
                  color: pin.enabled ? 'var(--ui-text-secondary)' : 'var(--ui-text-quaternary)'
                }
              })
            ]
          },
          pin.id
        )
      )

      const body =
        state.pins.length === 0
          ? jsx('div', {
              className: 'px-3 py-3 text-[0.75rem]',
              style: { color: 'var(--ui-text-quaternary)' },
              children:
                '板子是空的。点「＋ 钉一条」，把你要守住的那段内容放进来 —— 之后每一轮都会带上它。新钉的默认只在本会话生效。'
            })
          : rows

      return jsxs('div', {
        className: 'flex h-full flex-col overflow-hidden',
        children: [
          header,
          err
            ? jsx('div', {
                className: 'px-3 py-1 text-[0.6875rem]',
                style: { color: 'var(--ui-accent)' },
                children: '接口出错：' + err
              })
            : null,
          jsx('div', {
            className: 'flex-1 overflow-auto',
            style: { scrollbarWidth: 'thin' },
            children: body
          })
        ]
      })
    }

    ctx.register({
      id: 'pane',
      area: 'panes',
      title: '置顶板',
      data: {
        placement: 'top',
        dock: { pane: 'workspace', pos: 'top' },
        height: '200px'
      },
      render: () => jsx(Pane, {})
    })
  }
}

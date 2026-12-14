/**
 * Pinboard 置顶板 —— 桌面板
 * 钉在对话区顶部：一直看得见，改这里下一轮就生效。
 * 数据由 /api/plugins/pinboard/pins 提供（真身是 plugin-data/pinboard/pins.json）。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const ID = 'pinboard'
const EMPTY = { version: 1, pins: [], settings: { max_chars: 800 }, injected_chars: 0 }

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

export default {
  id: ID,
  name: 'Pinboard 置顶板',

  register(ctx) {
    function Pane() {
      const [state, setState] = useState(EMPTY)
      const [err, setErr] = useState(null)
      const [dirty, setDirty] = useState(false)
      const timer = useRef(null)

      const load = useCallback(async () => {
        try {
          const next = parse(await ctx.rest('/pins'))
          if (next && Array.isArray(next.pins)) {
            setState(next)
            setErr(null)
          }
        } catch (e) {
          setErr(String(e && e.message ? e.message : e))
        }
      }, [])

      useEffect(() => {
        load()
        const t = setInterval(load, 15000)
        return () => clearInterval(t)
      }, [load])

      const flush = useCallback(async patch => {
        try {
          const next = parse(
            await ctx.rest('/pins', { method: 'POST', body: patch })
          )
          if (next && Array.isArray(next.pins)) setState(next)
          setErr(null)
          setDirty(false)
        } catch (e) {
          setErr(String(e && e.message ? e.message : e))
        }
      }, [])

      // 改一下就存，600ms 防抖；不打断输入
      const schedule = useCallback(
        next => {
          setState(next)
          setDirty(true)
          if (timer.current) clearTimeout(timer.current)
          timer.current = setTimeout(() => flush(next), 600)
        },
        [flush]
      )

      const patchPin = (id, field, value) => {
        const next = {
          ...state,
          pins: state.pins.map(p => (p.id === id ? { ...p, [field]: value } : p))
        }
        schedule({ version: next.version, pins: next.pins, settings: next.settings })
      }

      const addPin = () => {
        const next = {
          ...state,
          pins: [
            ...state.pins,
            {
              id: newId(),
              title: '新的钉住',
              text: '（在这里写你要钉住的内容，比如：我们现在的方案是 X，不要转到 Y）',
              enabled: true,
              created: new Date().toISOString(),
              updated: new Date().toISOString()
            }
          ]
        }
        schedule({ version: next.version, pins: next.pins, settings: next.settings })
      }

      const removePin = id => {
        const next = { ...state, pins: state.pins.filter(p => p.id !== id) }
        schedule({ version: next.version, pins: next.pins, settings: next.settings })
      }

      const enabledCount = state.pins.filter(p => p.enabled).length
      const used = state.injected_chars || 0
      const budget = (state.settings && state.settings.max_chars) || 800
      const over = used > budget

      const header = jsxs('div', {
        className: 'flex items-center gap-2 px-3 py-1.5 shrink-0',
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
            children: `${enabledCount}/${state.pins.length} 条启用 · 每轮注入 ${used} / ${budget} 字`
          }),
          over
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
            className:
              'text-[0.6875rem] px-2 py-0.5 rounded hover:bg-(--chrome-action-hover)',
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
                    onChange: e => patchPin(pin.id, 'enabled', e.target.checked),
                    style: { accentColor: 'var(--ui-accent)' }
                  }),
                  jsx('input', {
                    value: pin.title,
                    onChange: e => patchPin(pin.id, 'title', e.target.value),
                    className: 'flex-1 bg-transparent outline-none text-[0.75rem] font-medium',
                    style: {
                      color: pin.enabled ? 'var(--ui-text-primary)' : 'var(--ui-text-quaternary)'
                    }
                  }),
                  jsx('button', {
                    type: 'button',
                    className:
                      'text-[0.6875rem] px-1.5 rounded hover:bg-(--chrome-action-hover)',
                    style: { color: 'var(--ui-text-quaternary)' },
                    onClick: () => removePin(pin.id),
                    title: '删掉这条',
                    children: '✕'
                  })
                ]
              }),
              jsx('textarea', {
                value: pin.text,
                onChange: e => patchPin(pin.id, 'text', e.target.value),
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
                '板子是空的。点右上「＋ 钉一条」，把你要守住的那段内容放进来 —— 之后每一轮都会带上它。'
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

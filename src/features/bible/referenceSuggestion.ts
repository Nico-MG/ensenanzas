import { Extension } from '@tiptap/core'
import { Suggestion, type SuggestionProps } from '@tiptap/suggestion'
import type { BibleReference } from '@/features/library/types'
import { findBibleReferenceAtEnd, parseBibleReferenceQuery } from './detector'
import { lookupBibleReference } from './provider'
import { formatBibleReferenceHtml } from './referenceFormatter'

interface BibleSuggestionItem {
  reference: BibleReference
  error?: string
}

function referenceLabel(reference: BibleReference): string {
  return `${reference.book} ${reference.chapter}:${reference.verseStart}${reference.verseEnd ? `-${reference.verseEnd}` : ''}`
}

function renderPopup(props: SuggestionProps<BibleSuggestionItem, BibleSuggestionItem>, popup: HTMLElement) {
  popup.replaceChildren()

  if (props.loading) {
    const loading = document.createElement('p')
    loading.className = 'px-4 py-3 text-sm text-slate-500'
    loading.textContent = 'Buscando el texto RVR1960…'
    popup.append(loading)
    return
  }

  const item = props.items[0]
  if (!item) {
    const empty = document.createElement('p')
    empty.className = 'px-4 py-3 text-sm text-slate-500'
    empty.textContent = 'No se encontró texto para esa cita.'
    popup.append(empty)
    return
  }

  if (item.error) {
    const error = document.createElement('p')
    error.className = 'px-4 py-3 text-sm text-red-700'
    error.setAttribute('role', 'alert')
    error.textContent = item.error
    popup.append(error)
    return
  }

  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'block w-full px-4 py-3 text-left hover:bg-blue-50 focus:bg-blue-50 focus:outline-none'
  button.setAttribute('role', 'option')

  const label = document.createElement('span')
  label.className = 'block text-sm font-semibold text-slate-900'
  label.textContent = `${referenceLabel(item.reference)} — RVR1960`

  const text = document.createElement('span')
  text.className = 'mt-1 block max-h-20 overflow-hidden text-xs leading-5 text-slate-600'
  text.textContent = item.reference.text

  button.append(label, text)
  button.addEventListener('mousedown', (event) => {
    event.preventDefault()
    props.command(item)
  })
  popup.append(button)
}

export function createBibleReferenceSuggestion(teachingId: string) {
  return Extension.create({
    name: 'bibleReferenceSuggestion',

    addProseMirrorPlugins() {
      return [
        Suggestion<BibleSuggestionItem, BibleSuggestionItem>({
          editor: this.editor,
          char: '',
          allowSpaces: true,
          allowedPrefixes: null,
          debounce: 350,
          findSuggestionMatch: ({ $position }) => {
            const text = $position.parent.textBetween(0, $position.parentOffset, '\n')
            const match = findBibleReferenceAtEnd(text)
            if (!match) return null

            return {
              range: {
                from: $position.start() + match.start,
                to: $position.pos,
              },
              query: match.query,
              text: match.query,
            }
          },
          items: async ({ query, signal }) => {
            const reference = parseBibleReferenceQuery(query, teachingId)
            if (!reference) return []

            try {
              const result = await lookupBibleReference(reference, signal)
              return [{
                reference: {
                  ...reference,
                  text: result.text,
                  sourceUrl: result.sourceUrl,
                },
              }]
            } catch (error) {
              if (signal.aborted) return []
              return [{
                reference,
                error: error instanceof Error ? error.message : 'No se pudo consultar la cita.',
              }]
            }
          },
          command: ({ editor, range, props }) => {
            if (props.error) return
            editor.chain().focus().insertContentAt(range, formatBibleReferenceHtml(props.reference)).run()
          },
          render: () => {
            let popup: HTMLDivElement | null = null
            let unmount: (() => void) | null = null
            let currentProps: SuggestionProps<BibleSuggestionItem, BibleSuggestionItem> | null = null

            return {
              onStart: (props) => {
                popup = document.createElement('div')
                popup.className = 'z-50 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl'
                popup.setAttribute('role', 'listbox')
                currentProps = props
                renderPopup(props, popup)
                unmount = props.mount(popup)
              },
              onUpdate: (props) => {
                currentProps = props
                if (popup) renderPopup(props, popup)
              },
              onExit: () => {
                unmount?.()
                unmount = null
                popup = null
                currentProps = null
              },
              onKeyDown: ({ event }) => {
                if (event.key !== 'Enter' || !currentProps || currentProps.loading) return false
                const item = currentProps.items.find((candidate) => !candidate.error)
                if (!item) return false
                event.preventDefault()
                currentProps.command(item)
                return true
              },
            }
          },
        }),
      ]
    },
  })
}

import type { Teaching } from '@/features/library/types'
import type { DesignerTextAppearance, DesignerTextStyles } from '@/features/library/types'
import { getThemeBackgroundStyle, themes } from './themes'
import {
  designerFontFamilies,
  getDesignerTextStyles,
} from './textStyles'

interface DesignerScreenProps {
  teachings: Teaching[]
  activeTeaching: Teaching | null
  onSelectTeaching: (teaching: Teaching) => void
  onThemeChange: (themeId: string) => void
  onDesignerTextStylesChange: (styles: DesignerTextStyles) => void
  onBack: () => void
}

interface AppearanceEditorProps {
  title: string
  appearance: DesignerTextAppearance
  onChange: (changes: Partial<DesignerTextAppearance>) => void
  backgroundTransparency?: number
  onBackgroundTransparencyChange?: (transparency: number) => void
}

function AppearanceEditor({
  title,
  appearance,
  onChange,
  backgroundTransparency,
  onBackgroundTransparencyChange,
}: AppearanceEditorProps) {
  return (
    <fieldset className="rounded-xl border border-slate-200 p-4">
      <legend className="px-1 text-sm font-semibold text-slate-800">{title}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-slate-600">
          Fuente
          <select
            value={appearance.fontFamily}
            onChange={(event) => onChange({ fontFamily: event.target.value })}
            className="mt-1 h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm"
          >
            {designerFontFamilies.map((fontFamily) => (
              <option key={fontFamily} value={fontFamily}>{fontFamily.split(',')[0]}</option>
            ))}
          </select>
        </label>
        <label className="text-xs font-medium text-slate-600">
          Tamaño (pt)
          <input
            type="number"
            min="8"
            max="72"
            step="1"
            value={appearance.fontSize}
            onChange={(event) => onChange({ fontSize: Number(event.target.value) })}
            className="mt-1 h-9 w-full rounded-md border border-slate-200 px-2 text-sm"
          />
        </label>
        <label className="flex items-center justify-between gap-3 text-xs font-medium text-slate-600">
          Color del texto
          <input
            type="color"
            value={appearance.color}
            onChange={(event) => onChange({ color: event.target.value })}
            className="h-8 w-12 cursor-pointer rounded border border-slate-200"
          />
        </label>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
          <input
            type="checkbox"
            checked={appearance.bold}
            onChange={(event) => onChange({ bold: event.target.checked })}
          />
          Mostrar en negrita
        </label>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
          <input
            type="checkbox"
            checked={appearance.italic}
            onChange={(event) => onChange({ italic: event.target.checked })}
          />
          Mostrar en cursiva
        </label>
        {onBackgroundTransparencyChange && backgroundTransparency !== undefined && (
          <label className="text-xs font-medium text-slate-600 sm:col-span-2">
            Transparencia del fondo blanco: {backgroundTransparency}%
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={backgroundTransparency}
              onChange={(event) => onBackgroundTransparencyChange(Number(event.target.value))}
              className="mt-2 block w-full"
            />
          </label>
        )}
      </div>
    </fieldset>
  )
}

export function DesignerScreen({
  teachings,
  activeTeaching,
  onSelectTeaching,
  onThemeChange,
  onDesignerTextStylesChange,
  onBack,
}: DesignerScreenProps) {
  const currentThemeId = activeTeaching?.themeId ?? 'azul'
  const activeTheme = themes.find((theme) => theme.id === currentThemeId) ?? themes[0]
  const textStyles = getDesignerTextStyles(activeTheme, activeTeaching?.designerTextStyles)

  function updateCover(changes: Partial<DesignerTextAppearance>) {
    onDesignerTextStylesChange({ ...textStyles, cover: { ...textStyles.cover, ...changes } })
  }

  function updateHeader(changes: Partial<DesignerTextAppearance>) {
    onDesignerTextStylesChange({
      ...textStyles,
      presentationHeader: { ...textStyles.presentationHeader, ...changes },
    })
  }

  function updateGlobalFont(fontFamily: string) {
    onDesignerTextStylesChange({
      ...textStyles,
      global: { ...textStyles.global, fontFamily },
      cover: { ...textStyles.cover, fontFamily },
      presentationHeader: { ...textStyles.presentationHeader, fontFamily },
      content: {
        ...textStyles.content,
        verse: { ...textStyles.content.verse, fontFamily },
        emphasis: { ...textStyles.content.emphasis, fontFamily },
        body: { ...textStyles.content.body, fontFamily },
      },
      questionAnswer: {
        heading: { ...textStyles.questionAnswer.heading, fontFamily },
        question: { ...textStyles.questionAnswer.question, fontFamily },
        answer: { ...textStyles.questionAnswer.answer, fontFamily },
      },
    })
  }

  function updateVerse(changes: Partial<DesignerTextAppearance>) {
    onDesignerTextStylesChange({
      ...textStyles,
      content: { ...textStyles.content, verse: { ...textStyles.content.verse, ...changes } },
    })
  }

  function updateEmphasis(changes: Partial<DesignerTextAppearance>) {
    onDesignerTextStylesChange({
      ...textStyles,
      content: { ...textStyles.content, emphasis: { ...textStyles.content.emphasis, ...changes } },
    })
  }

  function updateBody(changes: Partial<DesignerTextAppearance> & { backgroundTransparency?: number }) {
    onDesignerTextStylesChange({
      ...textStyles,
      content: { ...textStyles.content, body: { ...textStyles.content.body, ...changes } },
    })
  }

  function updateQuestion(changes: Partial<DesignerTextAppearance>) {
    onDesignerTextStylesChange({
      ...textStyles,
      questionAnswer: {
        ...textStyles.questionAnswer,
        question: { ...textStyles.questionAnswer.question, ...changes },
      },
    })
  }

  function updateAnswer(changes: Partial<DesignerTextAppearance>) {
    onDesignerTextStylesChange({
      ...textStyles,
      questionAnswer: {
        ...textStyles.questionAnswer,
        answer: { ...textStyles.questionAnswer.answer, ...changes },
      },
    })
  }

  return (
    <div className="mx-auto min-h-[calc(100vh-4rem)] max-w-6xl px-6 py-8 lg:px-10">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm font-semibold text-blue-700">Diseñador</p>
          <h1 className="mt-1 text-3xl font-bold text-slate-950">Temas visuales</h1>
          <p className="mt-2 text-sm text-slate-500">Selecciona un tema global para la enseñanza activa.</p>
        </div>
        <button type="button" onClick={onBack} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">
          Volver
        </button>
      </div>

      {teachings.length > 0 && (
        <label className="mt-6 block max-w-md">
          <span className="mb-2 block text-sm font-semibold text-slate-700">Enseñanza</span>
          <select
            value={activeTeaching?.id ?? ''}
            onChange={(event) => {
              const teaching = teachings.find((item) => item.id === event.target.value)
              if (teaching) onSelectTeaching(teaching)
            }}
            className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
          >
            {teachings.map((teaching) => (
              <option key={teaching.id} value={teaching.id}>{teaching.title}</option>
            ))}
          </select>
        </label>
      )}

      {teachings.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
          Crea una enseñanza antes de configurar un tema.
        </div>
      ) : (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {themes.map((theme) => (
            <button
              key={theme.id}
              type="button"
              onClick={() => onThemeChange(theme.id)}
              className={`rounded-2xl border bg-white p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md ${
                currentThemeId === theme.id ? 'border-blue-500 ring-4 ring-blue-100' : 'border-slate-200'
              }`}
            >
              <div
                className="aspect-video rounded-xl p-5"
                style={{
                  ...getThemeBackgroundStyle(theme),
                  color: theme.titleColor,
                  fontFamily: theme.fontFamily,
                  position: 'relative',
                }}
              >
                {theme.id === 'claves-celestes' ? (
                  <>
                    <div className="absolute right-[8%] top-[6%] flex aspect-square w-[12%] items-center justify-center rounded-full border border-white text-[6px]">LOGO</div>
                    <p className="absolute left-0 top-0 text-[clamp(10px,2vw,24px)] font-bold">CLASE HIJOS DE DIOS</p>
                    <p className="absolute bottom-[8%] right-0 text-right text-[clamp(9px,1.7vw,20px)]">¡ BIENVENIDOS !</p>
                  </>
                ) : (
                  <>
                    <div className="h-1.5 w-10 rounded" style={{ background: theme.accentColor }} />
                    <p className="mt-5 text-lg font-bold">La fe que transforma</p>
                    <div className="mt-3 rounded-md px-3 py-2 text-xs" style={{ background: theme.surface, color: theme.textColor }}>
                      Contenido de ejemplo
                    </div>
                  </>
                )}
              </div>
              <div className="mt-4 flex items-center justify-between">
                <div>
                  <p className="font-semibold text-slate-900">{theme.name}</p>
                  <p className="mt-1 text-xs text-slate-500">{theme.description}</p>
                </div>
                {currentThemeId === theme.id && (
                  <span className="rounded-full bg-blue-100 px-2.5 py-1 text-xs font-semibold text-blue-700">Activo</span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      {activeTeaching?.importedSlideImageKeys?.length ? (
        <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Esta presentación se importó como imágenes; los ajustes de tipografía del Diseñador se aplican a diapositivas generadas desde texto editable.
        </p>
      ) : null}

      {activeTeaching && (
        <div className="mt-8 space-y-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-4 text-xl font-bold text-slate-900">Estilo global</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-medium text-slate-600">
                Fuente para todas las diapositivas
                <select
                  value={textStyles.global.fontFamily}
                  onChange={(event) => updateGlobalFont(event.target.value)}
                  className="mt-1 h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm"
                >
                  {designerFontFamilies.map((fontFamily) => (
                    <option key={fontFamily} value={fontFamily}>{fontFamily.split(',')[0]}</option>
                  ))}
                </select>
              </label>
              <label className="flex items-center justify-between gap-3 text-xs font-medium text-slate-600">
                Fondo de contenido
                <input
                  type="color"
                  value={textStyles.global.background}
                  onChange={(event) =>
                    onDesignerTextStylesChange({
                      ...textStyles,
                      global: { ...textStyles.global, background: event.target.value },
                    })
                  }
                  className="h-8 w-12 cursor-pointer rounded border border-slate-200"
                />
              </label>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              El fondo configurado individualmente en una diapositiva tiene prioridad sobre este valor.
            </p>
          </section>

          <h2 className="text-xl font-bold text-slate-900">Tipografía por tipo de diapositiva</h2>
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="mb-4 text-sm font-semibold text-slate-800">Portadas</h3>
            <AppearanceEditor title="Título de portada" appearance={textStyles.cover} onChange={updateCover} />
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {([
                ['cover', 'Fondo de portada inicial'],
                ['closingCover', 'Fondo de portada final'],
              ] as const).map(([key, title]) => (
                <label key={key} className="flex items-center justify-between gap-3 text-xs font-medium text-slate-600">
                  {title}
                  <input
                    type="color"
                    value={textStyles.backgrounds[key]}
                    onChange={(event) =>
                      onDesignerTextStylesChange({
                        ...textStyles,
                        backgrounds: { ...textStyles.backgrounds, [key]: event.target.value },
                      })
                    }
                    className="h-8 w-12 cursor-pointer rounded border border-slate-200"
                  />
                </label>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="mb-4 text-sm font-semibold text-slate-800">Encabezado de contenido</h3>
            <AppearanceEditor
              title={activeTeaching.presentationHeader || 'Título de la enseñanza'}
              appearance={textStyles.presentationHeader}
              onChange={updateHeader}
            />
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="mb-4 text-sm font-semibold text-slate-800">Preguntas y respuestas</h3>
            <label className="mb-4 flex max-w-sm items-center justify-between gap-3 text-xs font-medium text-slate-600">
              Fondo de preguntas y respuestas
              <input
                type="color"
                value={textStyles.backgrounds.questionAnswer}
                onChange={(event) =>
                  onDesignerTextStylesChange({
                    ...textStyles,
                    backgrounds: {
                      ...textStyles.backgrounds,
                      questionAnswer: event.target.value,
                    },
                  })
                }
                className="h-8 w-12 cursor-pointer rounded border border-slate-200"
              />
            </label>
            <div className="grid gap-4 lg:grid-cols-2">
              <AppearanceEditor
                title="Encabezado de preguntas"
                appearance={textStyles.questionAnswer.heading}
                onChange={(changes) =>
                  onDesignerTextStylesChange({
                    ...textStyles,
                    questionAnswer: {
                      ...textStyles.questionAnswer,
                      heading: { ...textStyles.questionAnswer.heading, ...changes },
                    },
                  })
                }
              />
              <AppearanceEditor title="Pregunta" appearance={textStyles.questionAnswer.question} onChange={updateQuestion} />
              <AppearanceEditor title="Respuesta" appearance={textStyles.questionAnswer.answer} onChange={updateAnswer} />
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="mb-4 text-sm font-semibold text-slate-800">Contenido</h3>
            <div className="grid gap-4 xl:grid-cols-3">
              <AppearanceEditor title="Versículos" appearance={textStyles.content.verse} onChange={updateVerse} />
              <AppearanceEditor title="Texto con énfasis" appearance={textStyles.content.emphasis} onChange={updateEmphasis} />
              <AppearanceEditor
                title="Texto normal"
                appearance={textStyles.content.body}
                onChange={updateBody}
                backgroundTransparency={textStyles.content.body.backgroundTransparency}
                onBackgroundTransparencyChange={(backgroundTransparency) => updateBody({ backgroundTransparency })}
              />
            </div>
          </section>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-sm font-semibold text-slate-800">Personalizaciones por diapositiva</p>
            <p className="mt-1 text-sm text-slate-500">
              {Object.keys(activeTeaching.slideCustomizations ?? {}).length === 0
                ? 'Esta enseñanza aún no tiene ajustes individuales.'
                : `${Object.keys(activeTeaching.slideCustomizations ?? {}).length} diapositiva(s) personalizadas.`}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

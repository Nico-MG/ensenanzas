import { useEffect, useState } from 'react'

const DATABASE_NAME = 'ensenappt-assets'
const STORE_NAME = 'slide-images'

let databasePromise: Promise<IDBDatabase> | undefined

function openDatabase(): Promise<IDBDatabase> {
  if (!databasePromise) {
    databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore(STORE_NAME)
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('No se pudo abrir el almacenamiento local.'))
    }).catch((error: unknown) => {
      databasePromise = undefined
      throw error
    })
  }
  return databasePromise
}

export async function storeImportedSlideImages(images: Blob[]): Promise<string[]> {
  const database = await openDatabase()
  const keys = images.map(() => crypto.randomUUID())
  const transaction = database.transaction(STORE_NAME, 'readwrite')
  const store = transaction.objectStore(STORE_NAME)

  images.forEach((image, index) => store.put(image, keys[index]))

  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve(keys)
    transaction.onerror = () => reject(transaction.error ?? new Error('No se pudieron guardar las imágenes de las diapositivas.'))
    transaction.onabort = () => reject(transaction.error ?? new Error('No se pudieron guardar las imágenes de las diapositivas.'))
  })
}

export async function getImportedSlideImage(key: string): Promise<Blob> {
  const database = await openDatabase()
  const transaction = database.transaction(STORE_NAME, 'readonly')
  const request = transaction.objectStore(STORE_NAME).get(key)

  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      if (request.result instanceof Blob) {
        resolve(request.result)
      } else {
        reject(new Error('No se encontró la imagen de una diapositiva importada.'))
      }
    }
    request.onerror = () => reject(request.error ?? new Error('No se pudo cargar una imagen de diapositiva.'))
  })
}

export async function deleteImportedSlideImages(keys: string[]): Promise<void> {
  if (keys.length === 0) return

  const database = await openDatabase()
  const transaction = database.transaction(STORE_NAME, 'readwrite')
  const store = transaction.objectStore(STORE_NAME)
  keys.forEach((key) => store.delete(key))

  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('No se pudieron eliminar las imágenes importadas.'))
    transaction.onabort = () => reject(transaction.error ?? new Error('No se pudieron eliminar las imágenes importadas.'))
  })
}

export function useImportedSlideImage(key: string | undefined): {
  url: string | undefined
  error: string | undefined
} {
  const [loaded, setLoaded] = useState<{
    key: string | undefined
    url?: string
    error?: string
  }>({ key: undefined })

  useEffect(() => {
    if (!key) return

    let active = true
    let objectUrl: string | undefined

    void getImportedSlideImage(key)
      .then((image) => {
        objectUrl = URL.createObjectURL(image)
        if (active) {
          setLoaded({ key, url: objectUrl })
        } else {
          URL.revokeObjectURL(objectUrl)
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setLoaded({
            key,
            error: error instanceof Error ? error.message : 'No se pudo cargar la diapositiva importada.',
          })
        }
      })

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [key])

  return loaded.key === key
    ? { url: loaded.url, error: loaded.error }
    : { url: undefined, error: undefined }
}

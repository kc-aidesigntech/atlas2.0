import type { SupabaseClient } from '@supabase/supabase-js'

const BUCKET = 'profile-images'
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i
const extensions = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']])
type MediaClient = SupabaseClient<any, any, any, any, any>
export type PhotoSubject = { kind: 'account' | 'enrollee'; id: string }

export async function uploadProfilePhoto(client: MediaClient, subject: PhotoSubject, file: File) {
  const extension = extensions.get(file.type)
  if (!extension) throw new Error('Choose a JPEG, PNG or WebP image.')
  if (!file.size || file.size > 5 * 1024 * 1024) throw new Error('The image must be nonempty and no larger than 5 MB.')
  if (!UUID.test(subject.id)) throw new Error('A valid profile is required.')
  const prefix = subject.kind === 'account' ? 'accounts' : 'enrollees'
  const path = `${prefix}/${subject.id}/${crypto.randomUUID()}.${extension}`
  const bucket = client.storage.from(BUCKET)
  // The multipart body carries the bytes without the chooser's original filename.
  const { error } = await bucket.upload(path, file.slice(0, file.size, file.type), { cacheControl: '0', contentType: file.type, upsert: false })
  if (error) throw error

  const atlas = client.schema('atlas')
  const result = subject.kind === 'account'
    ? await atlas.from('account_profile_images').upsert({ user_id: subject.id, storage_path: path, legacy_data_url: null })
    : await atlas.rpc('fn_set_primary_profile_image', {
      p_enrollee_id: subject.id, p_storage_path: path, p_mime_type: file.type, p_file_size_bytes: file.size
    })
  if (result.error) {
    // A confirmed rejection leaves no pointer. On an uncertain transport failure the private blob stays intact.
    if (result.status >= 400 && result.status < 500) await bucket.remove([path]).catch(() => undefined)
    throw result.error
  }
}

function encodedObjectKey(value: unknown, subject: PhotoSubject) {
  if (typeof value !== 'string' || /[:\\\u0000-\u001f]/.test(value)) return null
  const pieces = value.split('/')
  if (pieces.some(part => !part || part === '.' || part === '..')) return null
  if (subject.kind === 'account' && pieces[0] !== 'accounts') return null
  if (pieces[0] === 'accounts' && (subject.kind !== 'account' || pieces[1] !== subject.id)) return null
  if (pieces[0] === 'enrollees' && (subject.kind !== 'enrollee' || pieces[1] !== subject.id)) return null
  return pieces.map(encodeURIComponent).join('/')
}

/** Reads the current pointer and bytes with the viewer's session, never a roster or settings snapshot. */
export async function downloadProfilePhoto(client: MediaClient, subject: PhotoSubject, signal: AbortSignal): Promise<Blob | null> {
  if (!UUID.test(subject.id)) return null
  const atlas = client.schema('atlas')
  const result = subject.kind === 'account'
    ? await atlas.from('account_profile_images').select('storage_path,legacy_data_url').eq('user_id', subject.id).abortSignal(signal).maybeSingle()
    : await atlas.from('profile_images').select('storage_path').eq('enrollee_id', subject.id)
      .eq('storage_bucket', BUCKET).eq('is_primary', true).eq('intake_status', 'ready').abortSignal(signal).maybeSingle()
  if (result.error || !result.data || signal.aborted) return null
  if ('legacy_data_url' in result.data && typeof result.data.legacy_data_url === 'string') {
    const inline = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(result.data.legacy_data_url)
    if (!inline) return null
    return new Blob([Uint8Array.from(atob(inline[2]), char => char.charCodeAt(0))], { type: inline[1] })
  }
  const key = encodedObjectKey(result.data.storage_path, subject)
  if (!key) return null
  const { data, error } = await client.storage.from(BUCKET).download(key, {}, { cache: 'no-store', signal })
  return error || signal.aborted ? null : data
}

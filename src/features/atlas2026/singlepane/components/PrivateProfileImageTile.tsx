import React from 'react'
import { useSupabaseAuth } from '@/auth/SupabaseAuthProvider'
import AtlasImageUploadTile from '@/features/atlas2026/components/AtlasImageUploadTile'
import { downloadProfilePhoto, type PhotoSubject } from '../data-access/profileMediaStorage'

type Props = Omit<React.ComponentProps<typeof AtlasImageUploadTile>, 'imageSrc' | 'onImageError'> & {
  subject: 'account' | string | null
  fallbackSrc: string
}

export default function PrivateProfileImageTile({ subject, ...tile }: Props) {
  const { session, supabaseClient } = useSupabaseAuth()
  const viewer = session?.user.is_anonymous ? null : session?.user.id
  const id = subject === 'account' ? viewer : subject
  const kind = subject === 'account' ? 'account' : 'enrollee'
  return <PhotoTile key={`${viewer}:${kind}:${id}`} {...tile} kind={kind} id={viewer ? id : null}
    client={supabaseClient} sessionExpiry={session?.expires_at} />
}

function PhotoTile({ kind, id, client, sessionExpiry, fallbackSrc, onSelectFile, disabled, ...tile }: Omit<Props, 'subject'> & {
  kind: PhotoSubject['kind']
  id?: string | null
  client: ReturnType<typeof useSupabaseAuth>['supabaseClient']
  sessionExpiry?: number
}) {
  const [preview, setPreview] = React.useState<File | null>(null)
  const [revision, refresh] = React.useReducer(n => n + 1, 0)
  const [source, setSource] = React.useState<string | null>(null)

  React.useEffect(() => {
    const request = new AbortController()
    let objectUrl: string | null = null
    setSource(null)
    if (client && id) {
      const read = preview ? Promise.resolve(preview) : downloadProfilePhoto(client, { kind, id }, request.signal)
      void read.then(blob => {
        if (!request.signal.aborted && blob) {
          objectUrl = URL.createObjectURL(blob)
          setSource(objectUrl)
        }
      }).catch(() => { /* An unavailable photo leaves the local initials on screen. */ })
    }
    return () => {
      request.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [client, id, kind, preview, revision, sessionExpiry])

  async function replace(file: File) {
    if (!onSelectFile) return
    setPreview(file)
    try {
      await onSelectFile(file)
    } catch {
      // The upload hook supplies the error text; the next read restores the committed photo.
    } finally {
      setPreview(null)
      refresh()
    }
  }

  return <AtlasImageUploadTile {...tile} imageSrc={source || fallbackSrc} disabled={disabled || !id || Boolean(preview)}
    onSelectFile={onSelectFile ? replace : undefined}
    onImageError={event => { if (event.currentTarget.src !== fallbackSrc) event.currentTarget.src = fallbackSrc }} />
}

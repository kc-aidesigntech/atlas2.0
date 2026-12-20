import { useSupabaseAuth } from '@/auth/SupabaseAuthProvider'
import SinglePaneWorkspace from './shell/SinglePaneWorkspace'

export default function SinglePaneApp() {
  const { session } = useSupabaseAuth()
  // Switching accounts discards the previous account's loaded tier and pending settings requests.
  return <SinglePaneWorkspace key={session?.user.id ?? 'signed-out'} />
}

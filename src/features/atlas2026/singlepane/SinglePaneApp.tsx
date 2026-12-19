import { useSupabaseAuth } from '@/auth/SupabaseAuthProvider'
import SinglePaneWorkspace from './shell/SinglePaneWorkspace'

// Keep the public entry point intentionally small: the workspace module owns shell state,
// overlay routing, and panel mounting while this component remains the stable composer.
export default function SinglePaneApp() {
  const { session } = useSupabaseAuth()
  // Switching accounts discards the previous account's loaded tier and pending settings requests.
  return <SinglePaneWorkspace key={session?.user.id ?? 'signed-out'} />
}

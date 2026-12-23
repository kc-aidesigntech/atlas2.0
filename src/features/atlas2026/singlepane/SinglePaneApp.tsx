import { useSupabaseAuth } from '@/auth/SupabaseAuthProvider'
import { WorkspaceSessionProvider } from '@/features/atlas2026/shell/WorkspaceSession'
import SinglePaneWorkspace from './shell/SinglePaneWorkspace'

export default function SinglePaneApp() {
  const { session } = useSupabaseAuth()
  // Switching accounts discards the previous account's loaded tier and pending settings requests.
  return (
    <WorkspaceSessionProvider key={session?.user.id ?? 'signed-out'}>
      <SinglePaneWorkspace />
    </WorkspaceSessionProvider>
  )
}

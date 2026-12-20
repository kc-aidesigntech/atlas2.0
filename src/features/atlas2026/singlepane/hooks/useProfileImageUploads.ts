import { useState } from 'react'
import type { EnrolleeProfile } from '@/features/atlas2026/shared/contracts'
import {
  uploadAccountProfileImage,
  uploadEnrolleeProfileImage
} from '@/features/atlas2026/singlepane/data-access/singlepaneRepository'

interface ProfileImageUploadsInput {
  remoteSessionActive: boolean
  selectedEnrollee: EnrolleeProfile | null
  ensureEnrolleeImageWriteAllowed: () => void
}

export function useProfileImageUploads({
  remoteSessionActive,
  selectedEnrollee,
  ensureEnrolleeImageWriteAllowed
}: ProfileImageUploadsInput) {
  const [isUploadingProfileImage, setIsUploadingProfileImage] = useState(false)
  const [profileImageUploadError, setProfileImageUploadError] = useState<string | null>(null)
  const [isUploadingAccountProfileImage, setIsUploadingAccountProfileImage] = useState(false)
  const [accountProfileImageUploadError, setAccountProfileImageUploadError] = useState<string | null>(null)

  async function replaceAccountProfileImage(file: File) {
    setIsUploadingAccountProfileImage(true)
    setAccountProfileImageUploadError(null)
    try {
      if (remoteSessionActive) throw new Error('Exit troubleshooting mode before editing account settings.')
      await uploadAccountProfileImage(file)
    } catch (error) {
      setAccountProfileImageUploadError(error instanceof Error ? error.message : 'Unable to upload profile image.')
      throw error
    } finally {
      setIsUploadingAccountProfileImage(false)
    }
  }

  async function replaceSelectedEnrolleeProfileImage(file: File) {
    setIsUploadingProfileImage(true)
    setProfileImageUploadError(null)
    try {
      ensureEnrolleeImageWriteAllowed()
      if (!selectedEnrollee) throw new Error('Select an enrollee profile before uploading an image.')
      await uploadEnrolleeProfileImage(selectedEnrollee.id, file)
    } catch (error) {
      setProfileImageUploadError(error instanceof Error ? error.message : 'Unable to upload profile image.')
      throw error
    } finally {
      setIsUploadingProfileImage(false)
    }
  }

  return {
    isUploadingProfileImage,
    profileImageUploadError,
    isUploadingAccountProfileImage,
    accountProfileImageUploadError,
    replaceAccountProfileImage,
    replaceSelectedEnrolleeProfileImage
  }
}

import { IconSprite } from './components/IconSprite'
import { Preloader } from './components/Preloader'
import { AppShell } from './layouts/AppShell'
import { ReviewModal } from './components/ReviewModal'
import { ToastRegion } from './components/ToastRegion'
import { AddressModal } from './components/AddressModal'
import { BulkAddressModal } from './components/BulkAddressModal'
import { AllowlistModal } from './components/AllowlistModal'
import { AddressPickerModal } from './components/AddressPickerModal'
import { AddressBookSyncModal } from './components/AddressBookSyncModal'
import { AddressImportReviewModal } from './components/AddressImportReviewModal'
import { useSolventify } from './hooks/useSolventify'

export default function App() {
  useSolventify()

  return (
    <>
      <IconSprite />
      <Preloader />
      <AppShell />
      <ReviewModal />
      <ToastRegion />
      <AddressModal />
      <BulkAddressModal />
      <AllowlistModal />
      <AddressPickerModal />
      <AddressBookSyncModal />
      <AddressImportReviewModal />
    </>
  )
}

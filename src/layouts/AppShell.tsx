import { Sidebar } from './Sidebar'
import { Header } from './Header'
import { HomePage } from '../pages/HomePage'
import { AssetsPage } from '../pages/AssetsPage'
import { TransferPage } from '../pages/TransferPage'
import { AddressesPage } from '../pages/AddressesPage'
import { HistoryPage } from '../pages/HistoryPage'
import { SecurityPage } from '../pages/SecurityPage'
import { HelpPage } from '../pages/HelpPage'

export function AppShell() {
  return (
    <div className="shell">
      <Sidebar />
      <div id="mobileNavBackdrop" className="mobile-drawer-backdrop" aria-hidden="true" hidden />
      <div className="workspace">
        <Header />
        <main className="main">
          <HomePage />
          <AssetsPage />
          <TransferPage />
          <AddressesPage />
          <HistoryPage />
          <SecurityPage />
          <HelpPage />
        </main>
      </div>
    </div>
  )
}

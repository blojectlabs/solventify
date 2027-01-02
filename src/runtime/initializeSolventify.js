import { APP_CONFIG, networkName } from '../config/app'
import { INTEGRATION } from '../config/integration'
import { setupAddressBookSync } from './addressBookSyncBridge'
import { createIdleSession } from '../services/solventifyIdleSession'
import { confirmAction } from '../services/solventifyConfirm'
import { connectMessageWallet, disconnectMessageWallet, walletSigner, releaseStandardConnection } from '../services/solventifyMessageWallet'
import { SECURITY_CONFIG, getSecurityPreferences, saveSecurityPreferences } from '../config/security'
import { createWalletMonitor, injectedProvider } from '../services/solventifyWalletMonitor'
import { normalizeWalletError, walletIssue, WalletOperationError } from '../services/solventifyWalletErrors'
import { createScopedBookStorage, emptyBook } from '../services/solventifyAddressStorage'
import { createTransactionGuard } from '../services/solventifyTransactionGuard'
import { createSecurityActivity } from '../services/solventifySecurityActivity'
import { validateAddressFields } from '../services/solventifyValidation'
import { createFormValidation } from '../services/solventifyFormValidation'
import { parseAddressImport, planAddressImport, applyAddressImport, BOOK_FILE_BYTES as IMPORT_MAX_BYTES, BOOK_MAX_CONTACTS as IMPORT_MAX_CONTACTS } from '../services/solventifyAddressImport'
import { reviewAddressImport } from '../services/solventifyImportReview'
import { validateAmountEdit, validateTransferFields, MAX_BASE_UNITS } from '../services/solventifyTransferValidation'
import '../styles/fieldValidation.css'
import '../components/AddressBookSyncModal.css'
import { validAddress } from '../domain/address'
import { units as parseUnits, amountString as formatUnits, normalizeAmountDraft, amountModelValue } from '../domain/amounts'

// Compatibility controller for the original alpha interface
export function initializeSolventify() {
    const lifecycle = new AbortController();
    const timers = new Set();
    const intervals = new Set();
    const listen = (target, type, listener, options = {}) => {
        target?.addEventListener(type, listener, { ...options, signal: lifecycle.signal });
    };
    const scheduleTimeout = (work, delay) => {
        const timer = window.setTimeout(() => { timers.delete(timer); work(); }, delay);
        timers.add(timer);
        return timer;
    };
    const cancelTimeout = timer => { window.clearTimeout(timer); timers.delete(timer); };
    const scheduleInterval = (work, delay) => {
        const timer = window.setInterval(work, delay); intervals.add(timer); return timer;
    };

    const $ = id => document.getElementById(id);
    const RPC_STATUS = {
        notConfigured: { label: "Not configured", tone: 'na', detail: "Configure APP_CONFIG.rpcUrl to check the RPC service" },
        checking: { label: "Checking", tone: 'na', detail: "Read-only check in progress" },
        available: { label: "Available", tone: 'warn', detail: "The RPC reports a healthy status; cluster identity has not yet been verified" },
        verified: { label: "Verified", tone: 'ok', detail: "The RPC is healthy and matches the expected cluster genesis hash" },
        unverified: { label: "Unverified", tone: 'warn', detail: "The response does not verify RPC health or cluster identity" },
        offline: { label: "Offline", tone: 'bad', detail: "The browser reports no connection; the RPC was not checked" },
        unavailable: { label: "No response", tone: 'bad', detail: "Unable to obtain a valid RPC response; check the endpoint, CORS or connectivity" },
        wrongNetwork: { label: "Network mismatch", tone: 'bad', detail: "The genesis hash does not match the configured cluster. Check the endpoint" },
        invalidConfig: { label: "Check URL", tone: 'bad', detail: "Configure a public HTTPS URL or a route to your local backend" }
    };
    let rpcState = 'notConfigured', rpcRequestVersion = 0, rpcController = null;
    const decimals = Object.fromEntries(Object.entries(APP_CONFIG.assets).map(([asset, settings]) => [asset, settings.decimals]));
    const balances = Object.fromEntries(Object.keys(APP_CONFIG.assets).map(asset => [asset, null]));
    const WALLET_KEY = 'solventify.wallet.v1';
    const WALLET_NAMES = ['Phantom', 'Solflare', 'Backpack'];
    let wallet = null, walletAddress = null, valuationUsd = null, walletBusy = false, accountLoadVersion = 0;
    let bookSyncBridge = null;
    let addressRegistrationSession = null, bulkRegistrationSession = null, importRegistrationSession = null, importFormat = '';
    let controllerDisposed = false;
    let idleSession = null, walletOperationVersion = 0, walletMonitor = null;
    let securityPreferences = getSecurityPreferences();
    const securityActivity = createSecurityActivity();
    const transferGuard = createTransactionGuard(SECURITY_CONFIG.reviewLifetimeMs);
    const bookStore = createScopedBookStorage({
        getItem: key => window.localStorage.getItem(key),
        setItem: (key, value) => window.localStorage.setItem(key, value)
    });
    let bookLifecycle = new AbortController();
    let rows = [{ address: '', amount: '' }], history = [], pending = null, focusBefore = null;
    const networkLabel = () => 'Solana - ' + networkName();
    const hasBalance = asset => typeof balances[asset] === 'bigint';
    const balanceLabel = asset => wallet && hasBalance(asset) ? amountString(balances[asset], asset) + ' ' + asset : '—';
    const remainingLabel = (asset, amount) => wallet && hasBalance(asset) ? amountString(balances[asset] - amount, asset) + ' ' + asset : '—';
    const accountContext = () => ({ provider: wallet, address: walletAddress, network: APP_CONFIG.network, rpcUrl: APP_CONFIG.rpcUrl, assets: APP_CONFIG.assets });
    function clearAccountData() {
        for (const asset of Object.keys(balances)) balances[asset] = null;
        valuationUsd = null; history = []; pending = null;
    }
    function parseBalance(value) {
        if (typeof value === 'bigint') return value >= 0n ? value : null;
        if (typeof value === 'string' && /^\d+$/.test(value)) return BigInt(value);
        return null;
    }
    async function refreshAccountData() {
        const version = ++accountLoadVersion;
        if (!wallet || !walletAddress) return;
        const context = accountContext();
        const [portfolioResult, historyResult] = await Promise.allSettled([
            Promise.resolve().then(() => typeof INTEGRATION.fetchPortfolio === 'function' ? INTEGRATION.fetchPortfolio(context) : null),
            Promise.resolve().then(() => typeof INTEGRATION.fetchHistory === 'function' ? INTEGRATION.fetchHistory(context) : null)
        ]);
        if (version !== accountLoadVersion || walletAddress !== context.address) return;
        const data = portfolioResult.status === 'fulfilled' ? portfolioResult.value : null;
        for (const asset of Object.keys(balances)) balances[asset] = parseBalance(data?.balances?.[asset]);
        valuationUsd = typeof data?.valuationUsd === 'number' && Number.isFinite(data.valuationUsd) && data.valuationUsd >= 0 ? data.valuationUsd : null;
        const records = historyResult.status === 'fulfilled' && Array.isArray(historyResult.value) ? historyResult.value : [];
        const signatures = new Set();
        history = records.filter(item => item && item.status === 'confirmed'
            && typeof item.signature === 'string' && /^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(item.signature)
            && Object.hasOwn(TRANSFER_MODES, item.mode)
            && Array.isArray(item.totals) && item.totals.every(v => typeof v === 'string')
            && Number.isSafeInteger(item.count) && item.count >= 1
            && Number.isSafeInteger(item.transfers) && item.transfers >= item.count
            && typeof item.date === 'string'
            && !signatures.has(item.signature) && signatures.add(item.signature))
            .map(item => ({ ...item, totals: [...item.totals] }));
        refresh();
        if ($('history').classList.contains('active')) renderHistory();
        if (portfolioResult.status === 'rejected' || historyResult.status === 'rejected') toast("Unable to retrieve all account data", 'warning', "Incomplete data");
    }

    // Native select enhancement
    const svSelectRegistry = new WeakMap();
    let svSelectCounter = 0, svSelectActive = null, svSelectPopup = null, svSelectHighlight = -1;
    let svSelectTypeBuffer = '', svSelectTypeTimer = null;
    function svSelectLabel(select) {
        const existing = select.getAttribute('aria-label');
        if (existing) return existing;
        const label = select.closest('label') || select.labels?.[0];
        const name = label ? [...label.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).filter(Boolean).join(' ') : '';
        return name || "Select an option";
    }
    function svSelectSync(select) {
        const state = svSelectRegistry.get(select);
        if (!state) return;
        const text = select.selectedOptions[0]?.textContent || "Select";
        state.value.textContent = text;
        state.button.setAttribute('aria-label', state.label + ': ' + text);
        state.button.disabled = select.disabled;
        if (svSelectActive === state && select.disabled) svSelectClose();
    }
    function enhanceSelects(root = document) {
        root.querySelectorAll('select').forEach(select => {
            if (select.multiple || select.size > 1) return;
            select.classList.add('sv-select');
            let state = svSelectRegistry.get(select);
            if (!state) {
                const button = document.createElement('button'), value = document.createElement('span');
                const label = svSelectLabel(select);
                button.type = 'button'; button.id = 'sv-select-trigger-' + (++svSelectCounter);
                button.className = 'sv-select-trigger'; button.setAttribute('role', 'combobox');
                button.setAttribute('aria-haspopup', 'listbox'); button.setAttribute('aria-expanded', 'false');
                button.setAttribute('aria-controls', 'sv-select-popup');
                value.className = 'sv-select-value'; button.append(value, svgIcon('chevron'));
                state = { select, button, value, label };
                svSelectRegistry.set(select, state);
                select.insertAdjacentElement('afterend', button);
                const parentLabel = select.closest('label');
                if (parentLabel) parentLabel.htmlFor = button.id;
                select.hidden = true;
                select.addEventListener('change', () => svSelectSync(select));
                button.addEventListener('click', () => svSelectActive === state ? svSelectClose() : svSelectOpen(state));
                button.addEventListener('keydown', e => svSelectKey(e, state));
            }
            svSelectSync(select);
        });
    }
    function svSelectClose() {
        if (!svSelectActive) return;
        svSelectActive.button.setAttribute('aria-expanded', 'false');
        svSelectActive.button.removeAttribute('aria-activedescendant');
        if (svSelectPopup) { svSelectPopup.hidden = true; svSelectPopup.replaceChildren(); }
        svSelectActive = null; svSelectHighlight = -1; svSelectTypeBuffer = '';
        cancelTimeout(svSelectTypeTimer);
    }
    function svSelectPosition() {
        if (!svSelectActive) return;
        const b = svSelectActive.button;
        if (!b.isConnected || !b.getClientRects().length) { svSelectClose(); return; }
        const r = b.getBoundingClientRect(), w = document.documentElement.clientWidth, h = window.innerHeight, margin = 10, gap = 6;
        const width = Math.min(Math.max(r.width, 128), w - margin * 2);
        const left = Math.max(margin, Math.min(r.left, w - width - margin));
        const below = h - r.bottom - gap - margin, above = r.top - gap - margin;
        const upward = below < 150 && above > below;
        svSelectPopup.style.width = width + 'px';
        svSelectPopup.style.left = left + 'px';
        svSelectPopup.style.maxHeight = Math.max(36, Math.min(280, upward ? above : below)) + 'px';
        svSelectPopup.style.top = (upward ? Math.max(margin, r.top - gap - svSelectPopup.offsetHeight) : r.bottom + gap) + 'px';
    }
    function svSelectEnabled(state) {
        return [...state.select.options].map((o, i) => ({ o, i })).filter(({ o }) => !o.disabled && !o.hidden && !o.closest('optgroup')?.disabled).map(({ i }) => i);
    }
    function svSelectMark(index) {
        if (!svSelectActive || index < 0) return;
        svSelectHighlight = index;
        const options = [...svSelectPopup.children];
        options.forEach(o => o.classList.toggle('is-highlighted', Number(o.dataset.index) === index));
        const option = options.find(o => Number(o.dataset.index) === index);
        if (option) {
            svSelectActive.button.setAttribute('aria-activedescendant', option.id);
            if (option.offsetTop < svSelectPopup.scrollTop) svSelectPopup.scrollTop = option.offsetTop;
            if (option.offsetTop + option.offsetHeight > svSelectPopup.scrollTop + svSelectPopup.clientHeight) svSelectPopup.scrollTop = option.offsetTop + option.offsetHeight - svSelectPopup.clientHeight;
        }
    }
    function svSelectChoose(index) {
        const state = svSelectActive;
        if (!state || !svSelectEnabled(state).includes(index)) return;
        const { select, button, label } = state;
        svSelectClose();
        const old = select.selectedIndex;
        select.selectedIndex = index;
        svSelectSync(select);
        if (old !== index) {
            select.dispatchEvent(new Event('input', { bubbles: true }));
            select.dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (button.isConnected) button.focus({ preventScroll: true });
        else {
            const replacement = [...document.querySelectorAll('select.sv-select')].find(s => svSelectRegistry.get(s)?.label === label);
            svSelectRegistry.get(replacement)?.button.focus({ preventScroll: true });
        }
    }
    function svSelectOpen(state) {
        if (state.select.disabled) return;
        svSelectClose();
        if (!svSelectPopup) {
            svSelectPopup = document.createElement('div'); svSelectPopup.id = 'sv-select-popup';
            svSelectPopup.className = 'sv-select-popup'; svSelectPopup.setAttribute('role', 'listbox');
            svSelectPopup.hidden = true; document.body.append(svSelectPopup);
            svSelectPopup.addEventListener('pointerdown', e => { if (e.target.closest('.sv-select-option')) e.preventDefault(); });
            svSelectPopup.addEventListener('click', e => { const o = e.target.closest('.sv-select-option'); if (o) svSelectChoose(Number(o.dataset.index)); });
        }
        svSelectActive = state;
        svSelectPopup.setAttribute('aria-label', state.label);
        const enabled = svSelectEnabled(state);
        [...state.select.options].forEach((o, i) => {
            if (o.hidden) return;
            const item = document.createElement('div');
            item.className = 'sv-select-option'; item.id = 'sv-select-option-' + i; item.dataset.index = i;
            item.setAttribute('role', 'option'); item.setAttribute('aria-selected', String(i === state.select.selectedIndex));
            item.setAttribute('aria-disabled', String(!enabled.includes(i)));
            const label = document.createElement('span'); label.textContent = o.textContent; item.append(label);
            if (i === state.select.selectedIndex) item.append(svgIcon('check'));
            svSelectPopup.append(item);
        });
        svSelectPopup.hidden = false; state.button.setAttribute('aria-expanded', 'true');
        svSelectPopup.scrollTop = 0; svSelectPosition();
        svSelectMark(enabled.includes(state.select.selectedIndex) ? state.select.selectedIndex : (enabled[0] ?? -1));
    }
    function svSelectKey(e, state) {
        const key = e.key, isOpen = svSelectActive === state;
        if (key === 'Escape' && isOpen) { e.preventDefault(); e.stopPropagation(); svSelectClose(); return; }
        if (key === 'Tab') { if (isOpen) svSelectClose(); return; }
        if (key === 'Enter' || key === ' ') {
            e.preventDefault(); if (isOpen) svSelectChoose(svSelectHighlight); else svSelectOpen(state); return;
        }
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
            e.preventDefault();
            if (!isOpen) { svSelectOpen(state); return; }
            const enabled = svSelectEnabled(state); if (!enabled.length) return;
            const at = enabled.indexOf(svSelectHighlight);
            const i = key === 'Home' ? 0 : key === 'End' ? enabled.length - 1 : Math.max(0, Math.min(enabled.length - 1, at + (key === 'ArrowDown' ? 1 : -1)));
            svSelectMark(enabled[i]); return;
        }
        if (key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
            if (!isOpen) svSelectOpen(state);
            svSelectTypeBuffer += key.toLocaleLowerCase("en-US");
            cancelTimeout(svSelectTypeTimer); svSelectTypeTimer = scheduleTimeout(() => svSelectTypeBuffer = '', 600);
            const match = svSelectEnabled(state).find(i => state.select.options[i].textContent.trim().toLocaleLowerCase("en-US").startsWith(svSelectTypeBuffer));
            if (match !== undefined) svSelectMark(match);
        }
    }
    listen(document, 'pointerdown', e => {
        if (svSelectActive && !svSelectActive.button.contains(e.target) && !svSelectPopup.contains(e.target)) svSelectClose();
    });
    listen(document, 'focusin', e => {
        if (svSelectActive && e.target !== svSelectActive.button && !svSelectPopup.contains(e.target)) svSelectClose();
    });
    listen(window, 'resize', svSelectPosition);
    listen(window, 'scroll', e => { if (svSelectActive && e.target !== svSelectPopup) svSelectClose(); }, { capture: true, passive: true });

    // Local security diagnostics
    function renderSecurity() {
        renderSecurityPreferences();
        renderSecurityActivity();
        const https = location.protocol === 'https:';
        const online = navigator.onLine;
        const entries = transferEntries();
        const filled = entries.filter(r => r.address || r.amount);
        const addresses = filled.filter(r => r.address);
        const invalidAddress = addresses.some(r => !validAddress(r.address));
        const amountInvalid = filled.some(r => r.amount && (!ASSETS.includes(r.asset) || units(r.amount, r.asset) === null || units(r.amount, r.asset) <= 0n));
        const duplicate = new Set(); let hasDuplicate = false;
        for (const r of addresses) { const k = r.asset + '|' + r.address; if (duplicate.has(k)) hasDuplicate = true; duplicate.add(k); }
        const listDenied = bookState.enabled && addresses.some(r => !addressAllowed(r.address, r.asset));
        const allComplete = filled.length > 0 && filled.length === entries.length && filled.every(r => r.address && r.amount);
        const checks = [
            ["Scoped address storage", !wallet ? "na" : bookStore.current() ? "ok" : "bad", !wallet ? "Not connected" : bookStore.current() ? "Ready" : "Unavailable", "Local contacts and allowlist belong to the connected wallet and network"],
            ["Transfer submission", "na", "Not integrated", "Real fee estimation, exact transaction simulation, signing and confirmation are not enabled"],
            ["HTTPS connection", https ? 'ok' : 'warn', https ? "HTTPS active" : "No HTTPS", https ? "The page is served over HTTPS" : "A local file or HTTP page cannot verify an HTTPS connection"],
            ["Browser connection", online ? 'ok' : 'bad', online ? "Online" : "Offline", online ? "The browser reports a connection; this does not verify the RPC" : "The browser reports no connection"],
            ['Wallet', wallet && walletAddress ? 'ok' : 'na', wallet && walletAddress ? "Connected" : "Not connected", wallet && walletAddress ? wallet + " returned a valid public address" : "No wallet is connected"],
            ["Solana addresses", invalidAddress ? 'bad' : allComplete ? 'ok' : 'na', invalidAddress ? "Review" : allComplete ? "Valid format" : "Pending", invalidAddress ? "Some addresses have an invalid format" : allComplete ? "The entered addresses have a valid format; ownership is not verified" : "Complete the addresses and amounts in your draft"],
            ["Amounts and duplicates", amountInvalid || hasDuplicate ? 'bad' : allComplete ? 'ok' : 'na', amountInvalid || hasDuplicate ? "Review" : allComplete ? "Valid" : "Pending", amountInvalid || hasDuplicate ? "Check the amounts and duplicate asset-address combinations" : allComplete ? "Amounts and duplicates passed local validation" : "Enter amounts and addresses to verify the details"],
            ["Local allowlist", listDenied ? 'bad' : bookState.enabled ? (addresses.length ? 'ok' : 'na') : 'warn', listDenied ? "Not authorized" : bookState.enabled ? "Enabled" : "Disabled", listDenied ? "A destination address is not authorized for its asset" : bookState.enabled ? "Local restriction enabled; it does not change wallet permissions" : "You can enable the local restriction in Address Management"],
            ["Solana RPC", RPC_STATUS[rpcState].tone, RPC_STATUS[rpcState].label, RPC_STATUS[rpcState].detail + " This check does not validate or authorize transfers"],
            ["Malware and extensions", 'na', "Unavailable", "A website cannot scan the operating system or list all browser extensions"]
        ];
        const root = $('securityResults'); root.replaceChildren();
        for (const [title, state, status, description] of checks) {
            const row = document.createElement('div'); row.className = 'security-check'; row.dataset.state = state;
            row.append(svgIcon(state === 'ok' ? 'check' : state === 'bad' ? 'x' : 'help'));
            const body = document.createElement('div'); body.className = 'security-check-main';
            const heading = document.createElement('strong'); heading.textContent = title;
            const text = document.createElement('p'); text.textContent = description; body.append(heading, text);
            const badge = document.createElement('span'); badge.className = 'security-tag'; badge.textContent = status;
            row.append(body, badge); root.append(row);
        }
        $('securityCheckedAt').textContent = "Last checked: " + new Date().toLocaleTimeString("en-US", { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }

    function svgIcon(name, extra = '') {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'svg-icon' + (extra ? ' ' + extra : ''));
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('width', '24'); svg.setAttribute('height', '24');
        svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
        const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        use.setAttribute('href', '#sv-' + name);
        svg.append(use); return svg;
    }
    function setConnectLabel(label, connected = false) {
        const text = document.createElement('span'); text.className = 'connect-label'; text.textContent = label;
        $('connect').replaceChildren(svgIcon(connected ? 'wallet' : 'solana', 'icon-page'), text);
        $('connect').setAttribute('aria-label', connected ? "Manage wallet " + label : label);
    }
    const token = () => $('asset').value;
    const TRANSFER_MODES = {
        oneMany: { label: "One asset to multiple wallets", rowTitle: "Recipients", rowHelp: "Enter the address and amount for each transfer", add: "Add recipient" },
        manyOne: { label: "Multiple assets to one wallet", rowTitle: "Assets to transfer", rowHelp: "Select each asset and enter its amount", add: "Add asset" },
        manyMany: { label: "Multiple assets to multiple wallets", rowTitle: "Transfers", rowHelp: "Each row represents a transfer of one asset to one wallet. You can use the same wallet with another asset", add: "Add transfer" }
    };
    const ASSET_NAMES = { SOL: 'Solana (SOL)', USDC: 'USD Coin (USDC)', BOCE: 'Bloject (BOCE)' }, ASSET_ICONS = { SOL: 'solana', USDC: 'usdc', BOCE: 'boce' };
    const ASSETS = Object.keys(ASSET_NAMES);
    function emptyRow(asset = 'SOL') { return { address: '', amount: '', asset } }
    const drafts = { oneMany: { rows, recipient: { address: '' }, asset: 'SOL' }, manyOne: { rows: [emptyRow()], recipient: { address: '' } }, manyMany: { rows: [emptyRow()], recipient: { address: '' } } };
    let transferMode = 'oneMany';
    const currentDraft = () => drafts[transferMode];
    const rowToken = r => transferMode === 'oneMany' ? token() : r.asset;
    const rowAddress = r => transferMode === 'manyOne' ? currentDraft().recipient.address : r.address;
    const transferFieldIds = new WeakMap(), rejectedAmounts = new WeakMap();
    let transferFieldSequence = 0;
    function transferFieldName(row, kind) {
        if (!transferFieldIds.has(row)) transferFieldIds.set(row, ++transferFieldSequence);
        return 'transfer-' + transferFieldIds.get(row) + '-' + kind;
    }
    function transferFormErrors() {
        const shared = transferMode === 'manyOne';
        return validateTransferFields(rows.map(row => ({
            asset: rowToken(row), address: rowAddress(row), amount: row.amount,
            assetField: transferMode === 'oneMany' ? 'transfer-global-asset' : transferFieldName(row, 'asset'),
            addressField: transferFieldName(shared ? currentDraft().recipient : row, 'address'),
            amountField: transferFieldName(row, 'amount'),
            rejectedAmount: rejectedAmounts.get(row)
        })), { assets: APP_CONFIG.assets, balances, book: bookState, sharedRecipient: shared });
    }
    const transferValidation = createFormValidation({
        root: $('send'),
        fields: () => [...$('send').querySelectorAll('[data-transfer-field]')].map(control => ({
            name: control.dataset.transferField, control,
            visual: svSelectRegistry.get(control)?.button,
            messageAnchor: control.parentElement?.classList.contains('transfer-control') ? control.parentElement : undefined
        })),
        errors: transferFormErrors,
        signal: lifecycle.signal
    });
    $('asset').dataset.transferField = 'transfer-global-asset';
    // Exact base-unit amounts
    const units = (s, asset = token()) => parseUnits(s, asset);
    const amountString = (n, asset = token()) => formatUnits(n, asset);

    // Available row balance
    function maxAmountForRow(row) {
        const asset = rowToken(row);
        if (!wallet || !walletAddress || !hasBalance(asset)) return null;
        let remaining = balances[asset] > MAX_BASE_UNITS ? MAX_BASE_UNITS : balances[asset];
        for (const other of rows) {
            if (other !== row && rowToken(other) === asset) {
                remaining -= units(other.amount, asset) ?? 0n;
            }
        }
        return remaining > 0n ? remaining : 0n;
    }
    function checkAmountEdit(raw, row) {
        return validateAmountEdit(raw, rowToken(row), maxAmountForRow(row), row.amount);
    }
    function makeAmountField(row, i) {
        const wrap = document.createElement('div'); wrap.className = 'amount-field-wrap';
        const control = document.createElement('div'); control.className = 'transfer-control';
        const input = document.createElement('input');
        input.type = 'text'; input.className = 'field amount'; input.placeholder = '0.00';
        input.value = row.amount; input.inputMode = 'decimal';
        input.autocomplete = 'off'; input.spellcheck = false;
        input.dataset.amountRow = String(i);
        input.setAttribute('aria-label', "Amount in row " + (i + 1));
        input.dataset.transferField = transferFieldName(row, 'amount');
        input.required = true;
        function rejectAmount(message) {
            rejectedAmounts.set(row, 'Input not accepted. ' + message);
            showError();
            transferGuard.invalidate();
            transferValidation.touch(input.dataset.transferField);
        }
        let lastAccepted = input.value, previousCaret = input.value.length;

        const candidate = data => {
            const start = input.selectionStart ?? input.value.length;
            const end = input.selectionEnd ?? start;
            return input.value.slice(0, start) + data + input.value.slice(end);
        };
        const preventInvalidInsertion = (event, data) => {
            if (typeof data !== 'string') return;
            const result = checkAmountEdit(candidate(data), row);
            if (result.error) { event.preventDefault(); rejectAmount(result.error); }
        };
        input.addEventListener('beforeinput', event => {
            previousCaret = input.selectionStart ?? input.value.length;
            if (!event.isComposing && event.inputType?.startsWith('insert')) preventInvalidInsertion(event, event.data);
        });
        input.addEventListener('paste', event => {
            if (event.clipboardData) preventInvalidInsertion(event, event.clipboardData.getData('text/plain'));
        });
        input.addEventListener('input', event => {
            if (event.isComposing) return;
            const result = checkAmountEdit(input.value, row);
            if (result.error) {
                input.value = lastAccepted;
                const caret = Math.min(previousCaret, lastAccepted.length);
                input.setSelectionRange(caret, caret);
                rejectAmount(result.error);
                return;
            }
            if (input.value !== result.text) {
                const caret = Math.min(result.text.length, (input.selectionStart ?? result.text.length) + result.text.length - input.value.length);
                input.value = result.text;
                input.setSelectionRange(Math.max(0, caret), Math.max(0, caret));
            }
            lastAccepted = result.text;
            row.amount = result.model; rejectedAmounts.delete(row);
            refresh();
        });
        input.addEventListener('compositionend', () => input.dispatchEvent(new Event('input', { bubbles: true })));
        input.addEventListener('blur', () => {
            input.value = row.amount;
            lastAccepted = input.value;
        });

        const max = document.createElement('button'); max.type = 'button';
        max.className = 'amount-max'; max.textContent = 'MAX'; max.dataset.maxRow = String(i);
        max.setAttribute('aria-label', "Use the maximum available in row " + (i + 1));
        max.onclick = () => {
            const asset = rowToken(row), cap = maxAmountForRow(row);
            if (cap === null || cap <= 0n) return;
            const text = amountString(cap, asset);
            if (units(text, asset) === null) { rejectAmount("Unable to represent the available balance"); return; }
            row.amount = text; input.value = text; lastAccepted = text; rejectedAmounts.delete(row);
            refresh();
            // Fee estimation pending
            if (APP_CONFIG.assets[asset]?.native) toast("MAX for " + asset + " calculated before fees. Reserve the network fee before signing", 'warning', "Fee reserve");
        };
        control.append(input, max); wrap.append(control);
        return wrap;
    }
    function syncAmountControls() {
        const root = $('recipients');
        root.querySelectorAll('[data-amount-row]').forEach(input => {
            const row = rows[Number(input.dataset.amountRow)];
            if (!row) return;
            const asset = rowToken(row);
            input.title = "Amount of " + asset + " (up to " + decimals[asset] + " decimal places)";
        });
        root.querySelectorAll('[data-max-row]').forEach(button => {
            const row = rows[Number(button.dataset.maxRow)];
            if (!row) return;
            const asset = rowToken(row), cap = maxAmountForRow(row);
            button.disabled = cap === null || cap <= 0n;
            button.title = cap === null ? "Connect your wallet and wait for the balance of " + asset
                : cap <= 0n ? "No available balance remains for " + asset
                    : "Use up to " + amountString(cap, asset) + ' ' + asset + (APP_CONFIG.assets[asset]?.native ? " (before fees)" : '');
            button.setAttribute('aria-label', 'MAX: ' + button.title);
        });
    }
    function clearIncompatibleAmount(row) {
        rejectedAmounts.delete(row);
        if (row.amount && units(row.amount, rowToken(row)) === null) {
            row.amount = '';
            rejectedAmounts.set(row, "Amount cleared. Use up to " + decimals[rowToken(row)] + " decimal places");
            return true;
        }
        return false;
    }
    function transferEntries() { return rows.map(r => ({ asset: rowToken(r), address: rowAddress(r).trim(), amount: r.amount.trim() })) }
    function totalsByAsset(entries = transferEntries()) { const totals = {}; for (const r of entries) { const t = r.asset, n = units(r.amount, t); totals[t] = (totals[t] || 0n) + (n ?? 0n) } return totals }
    function countRecipients(entries = transferEntries()) { return new Set(entries.map(r => r.address).filter(Boolean)).size }
    function totalLines(totals) { return Object.entries(totals).map(([asset, n]) => amountString(n, asset) + ' ' + asset) }
    function showError(msg = '') { $('error').hidden = !msg; $('error').textContent = msg; }
    function setTransferMenuExpanded(expanded) {
        $('transferMenuItems').hidden = !expanded;
        $('transferMenuToggle').setAttribute('aria-expanded', String(expanded));
    }
    function startNewTransfer() {
        // Transfer drafts
        setTransferMode('oneMany');
    }
    function setTransferMode(mode) {
        if (!Object.hasOwn(TRANSFER_MODES, mode)) return;
        drafts[transferMode].rows = rows; drafts.oneMany.asset = $('asset').value;
        transferMode = mode; rows = currentDraft().rows; $('asset').value = drafts.oneMany.asset;
        showView('send');
        setStep(1);
        renderTransferMode();
        $('recipientsScroll').scrollTop = 0;
    }
    function updateModeNavigation() {
        const sending = $('send').classList.contains('active');
        document.querySelectorAll('.nav [data-mode]').forEach(button => {
            const selected = sending && button.dataset.mode === transferMode;
            button.classList.toggle('current-mode', selected);
            button.setAttribute('aria-current', selected ? 'page' : 'false');
        });
        $('transferMenuToggle').setAttribute('aria-current', 'false');
    }
    function renderTransferMode() {
        transferValidation.reset();
        const m = TRANSFER_MODES[transferMode], multi = transferMode !== 'oneMany', shared = transferMode === 'manyOne';
        $('modeHeading').textContent = "New transfer";
        $('globalAssetBlock').hidden = multi; $('sharedRecipientBlock').hidden = !shared;
        $('rowHeadingText').textContent = m.rowTitle; $('rowHelp').textContent = m.rowHelp; $('addLabel').textContent = m.add;
        $('recipientHead').className = 'recipient-head' + (shared ? ' mode-many-one' : transferMode === 'manyMany' ? ' mode-many-many' : '');
        const labels = shared ? ["Asset", "Amount", ''] : transferMode === 'manyMany' ? ["Asset", "Solana address", "Amount", ''] : ["Solana address", "Amount", ''];
        $('recipientHead').replaceChildren(...labels.map((l, i) => { const span = document.createElement('span'); span.textContent = l; if (l === "Amount") span.style.textAlign = 'right'; return span }));
        if (shared) { $('sharedRecipientField').replaceChildren(makeAddressField(currentDraft().recipient, "Shared recipient address")) }
        else $('sharedRecipientField').replaceChildren();
        updateModeNavigation(); renderRows();
    }
    function makeAddressField(r, label) {
        const wrap = document.createElement('div'); wrap.className = 'address-field-wrap';
        const control = document.createElement('div'); control.className = 'transfer-control';
        const addr = document.createElement('input'); addr.className = 'field'; addr.placeholder = "Wallet address"; addr.value = r.address; addr.setAttribute('aria-label', label); addr.autocomplete = 'off'; addr.autocapitalize = 'none'; addr.spellcheck = false; addr.required = true; addr.title = "Public Solana address";
        addr.dataset.transferField = transferFieldName(r, 'address');
        addr.oninput = () => { r.address = addr.value; refresh() };
        const b = document.createElement('button'); b.type = 'button'; b.className = 'address-picker-trigger'; b.title = "Choose saved address"; b.setAttribute('aria-label', "Choose saved address: " + label); b.append(svgIcon('book')); b.onclick = () => openAddressPicker(r);
        control.append(addr, b); wrap.append(control); return wrap;
    }
    function makeAssetField(r, i) {
        const wrap = document.createElement('div'); wrap.className = 'mode-token-field'; const select = document.createElement('select'); select.className = 'field'; select.setAttribute('aria-label', "Asset in row " + (i + 1));
        for (const asset of ASSETS) { const o = document.createElement('option'); o.value = asset; o.textContent = ASSET_NAMES[asset]; o.disabled = transferMode === 'manyOne' && rows.some(other => other !== r && other.asset === asset); select.append(o) }
        select.dataset.transferField = transferFieldName(r, 'asset');
        select.value = r.asset; select.onchange = () => {
            r.asset = select.value;
            const cleared = clearIncompatibleAmount(r);
            renderRows();
            if (cleared) transferValidation.touch(transferFieldName(r, 'amount'));
        };
        const balance = document.createElement('small'); balance.className = 'mode-token-balance'; balance.dataset.rowBalance = String(i); const assetLabel = document.createElement('span'); assetLabel.className = 'mobile-asset-label'; assetLabel.textContent = "Asset"; assetLabel.setAttribute('aria-hidden', 'true'); wrap.append(assetLabel, select, balance); return wrap;
    }
    function renderRows() {
        const root = $('recipients'), viewport = $('recipientsScroll'), previousScroll = viewport.scrollTop; root.replaceChildren(); const shared = transferMode === 'manyOne', multi = transferMode !== 'oneMany';
        rows.forEach((r, i) => {
            const line = document.createElement('div'); line.className = 'recipient' + (shared ? ' mode-many-one' : multi ? ' mode-many-many' : '');
            if (multi) line.append(makeAssetField(r, i));
            if (!shared) line.append(makeAddressField(r, "Recipient address " + (i + 1)));
            const del = document.createElement('button'); del.type = 'button'; del.className = 'remove'; del.append(svgIcon('trash')); del.setAttribute('aria-label', "Remove row " + (i + 1)); del.disabled = rows.length === 1; del.onclick = () => { rows.splice(i, 1); renderRows() };
            const amountWrap = document.createElement('div'); amountWrap.className = 'recipient-amount';
            const amountLabel = document.createElement('span'); amountLabel.className = 'mobile-amount-label'; amountLabel.textContent = "Amount"; amountLabel.setAttribute('aria-hidden', 'true');
            amountWrap.append(amountLabel, makeAmountField(r, i));
            line.append(amountWrap, del); root.append(line);
        }); enhanceSelects(); refresh(); viewport.scrollTop = previousScroll;
    }
    function refresh() {
        updateBookRegistrationAccess();
        const entries = transferEntries(), totals = totalsByAsset(entries), multi = transferMode !== 'oneMany', t = token();
        $('count').textContent = '(' + rows.length + ')'; $('num').textContent = countRecipients(entries); $('sendCount').textContent = entries.filter(r => r.address && units(r.amount, r.asset) > 0n).length;
        const list = $('modeTotals'); list.replaceChildren(); list.hidden = !multi; $('summaryNote').hidden = !multi;
        if (!multi) { const sum = totals[t] || 0n; $('totalLabel').textContent = "Total to transfer"; $('total').textContent = amountString(sum, t); $('sym').textContent = t; $('remaining').textContent = remainingLabel(t, sum); }
        else {
            $('totalLabel').textContent = "Assets to transfer"; $('total').textContent = Object.values(totals).filter(n => n > 0n).length; $('sym').textContent = "assets";
            const remaining = $('remaining'); remaining.replaceChildren(); remaining.classList.add('multi-remaining');
            for (const [asset, n] of Object.entries(totals)) {
                const line = document.createElement('div'); line.className = 'mode-total-line'; const label = document.createElement('span'); label.append(svgIcon(ASSET_ICONS[asset]), document.createTextNode(asset)); const value = document.createElement('strong'); value.textContent = amountString(n, asset) + ' ' + asset; line.append(label, value); list.append(line);
                if (wallet && hasBalance(asset)) { const item = document.createElement('span'); item.textContent = remainingLabel(asset, n); remaining.append(item); }
            }
            if (!remaining.childElementCount) remaining.textContent = '—';
        }
        if (!multi) $('remaining').classList.remove('multi-remaining');
        $('balance').textContent = balanceLabel(t); $('assetIcon').replaceChildren(svgIcon(ASSET_ICONS[t])); $('assetIcon').className = 'asset-icon ' + t.toLowerCase();
        document.querySelectorAll('[data-row-balance]').forEach(el => { const r = rows[Number(el.dataset.rowBalance)]; if (r) el.textContent = "Balance: " + balanceLabel(r.asset) });
        $('add').disabled = rows.length >= APP_CONFIG.maxTransferRows || (transferMode === 'manyOne' && rows.length >= ASSETS.length); syncAmountControls(); showError(); transferValidation.refresh();
        if ($('security').classList.contains('active')) renderSecurity();
        renderDashboard();
    }
    function resetTransfer() { currentDraft().rows = [emptyRow()]; currentDraft().recipient = { address: '' }; rows = currentDraft().rows; setStep(1); renderTransferMode(); $('recipientsScroll').scrollTop = 0; }
    function addTransferRow() {
        if (rows.length >= APP_CONFIG.maxTransferRows) return; let asset = 'SOL'; if (transferMode === 'manyOne') { asset = ASSETS.find(t => !rows.some(r => r.asset === t)); if (!asset) return }
        rows.push(emptyRow(asset)); renderRows();
        const viewport = $('recipientsScroll');
        viewport.scrollTop = viewport.scrollHeight;
        $('recipients').lastElementChild?.querySelector('.sv-select-trigger, input')?.focus({ preventScroll: true });
    }
    function transferContext() {
        const current = registrationWallet();
        return {
            provider: current?.provider ?? null, address: current?.address ?? null,
            network: APP_CONFIG.network, epoch: walletOperationVersion,
            bookKey: bookStore.key, bookCurrent: bookStore.current(), book: bookState,
            online: navigator.onLine, rpcVerified: rpcState === 'verified',
            balances, assets: APP_CONFIG.assets, maxRows: APP_CONFIG.maxTransferRows, parseUnits: units
        };
    }
    function validate() {
        return transferGuard.inspect(transferEntries(), transferContext()).errors[0] || '';
    }
    function reviewTransfer() {
        showError();
        if (!transferValidation.validate()) {
            transferGuard.invalidate();
            pending = null;
            return;
        }
        const epoch = walletOperationVersion, context = transferContext();
        if (epoch !== walletOperationVersion) return;
        const entries = transferEntries(), check = transferGuard.prepare(entries, context);
        const err = check.errors[0]; if (err) { showError(err); toast(err, 'warning', "Review transfer"); return }
        const totals = totalsByAsset(entries);
        pending = { mode: transferMode, entries: entries.map(r => ({ ...r })), totals: { ...totals }, count: countRecipients(entries) };
        $('reviewList').replaceChildren(); $('reviewMode').textContent = TRANSFER_MODES[transferMode].label + ' - ' + pending.count + " recipient(s) - " + entries.length + " transfer(s)";
        for (const [i, r] of entries.entries()) { const line = document.createElement('div'); line.className = 'review-row'; const addr = document.createElement('span'); addr.textContent = (i + 1) + '. ' + r.address; const value = document.createElement('b'); value.textContent = r.amount + ' ' + r.asset; line.append(addr, value); $('reviewList').append(line) }
        $('reviewTotal').replaceChildren(...totalLines(totals).map(text => { const el = document.createElement('span'); el.textContent = text; return el })); $('confirm').disabled = true;
        const notes = [];
        if (securityPreferences.newRecipientWarning && check.newRecipients.length) notes.push(check.newRecipients.length + ' recipient(s) are not saved for the selected assets. Verify their full addresses');
        notes.push(...check.blockers, 'Signing and submission integration is pending. No funds will be sent');
        $('reviewNotice').textContent = notes.join(' ');
        setStep(2); openModal('reviewModal');
        toast("Review the details before signing. Signing and submission are not yet integrated", 'info', "Transfer prepared");
    }
    function confirmTransfer() {
        // No signing/submission adapter is active in this alpha
        if (!pending) return;
        const result = transferGuard.verify(transferEntries(), transferContext());
        transferGuard.invalidate();
        if (!result.valid) {
            $('reviewNotice').textContent = result.reason || result.errors[0] || result.blockers[0];
            $('confirm').disabled = true;
            recordSecurity('Transfer blocked', 'Preflight or review validation did not pass', 'warning');
            return;
        }
        $('confirm').disabled = true;
        $('reviewNotice').textContent = "Signing and submission integration is pending";
        toast("No transaction has been submitted", 'warning', "Signing and submission unavailable");
    }
    function renderHistory() {
        const root = $('historyBody'); root.replaceChildren();
        if (!history.length) { const d = document.createElement('div'); d.className = 'empty'; d.innerHTML = "<h2>No transfers yet</h2><p>Confirmed transfers will appear here</p><button class=\"btn btn-primary\">Prepare a transfer</button>"; d.querySelector('button').prepend(svgIcon('plus')); d.querySelector('button').onclick = startNewTransfer; root.append(d); return }
        const wrap = document.createElement('div'); wrap.className = 'table-wrap'; wrap.tabIndex = 0; wrap.setAttribute('role', 'region'); wrap.setAttribute('aria-label', "Transaction history; scroll horizontally to view all columns"); const tab = document.createElement('table'); tab.className = 'history-table'; tab.innerHTML = "<thead><tr><th>Date</th><th>Mode</th><th>Total by asset</th><th>Recipients</th><th>Transfers</th><th>Status</th></tr></thead>"; const body = document.createElement('tbody');
        for (const item of history) { const tr = document.createElement('tr'); for (const value of [item.date, TRANSFER_MODES[item.mode].label, item.totals.join(' - '), item.count, item.transfers, "Confirmed"]) { const cell = document.createElement('td'); cell.textContent = value; tr.append(cell) } tr.lastChild.className = 'status-tag'; body.append(tr) }
        tab.append(body); wrap.append(tab); root.append(wrap);
    }

    // Toast notifications
    // Duration: ms; 0 = persistent
    const notifyToast = (() => {
        const active = new Map();
        let sequence = 0;
        const defaults = {
            success: { title: "Operation completed", duration: 5000, icon: 'check' },
            error: { title: "Unable to complete operation", duration: 8000, icon: 'x' },
            warning: { title: "Attention", duration: 7000, icon: '!' },
            info: { title: 'Solventify', duration: 5000, icon: 'i' },
            pending: { title: "Processing", duration: 0, icon: 'spinner' }
        };

        function removeEntry(id, entry) {
            cancelTimeout(entry.timer);
            cancelTimeout(entry.exitTimer);
            entry.card.remove();
            if (active.get(id) === entry) active.delete(id);
        }

        function dismiss(id, animate = true) {
            id = String(id);
            const entry = active.get(id);
            if (!entry) return;


            if (!animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                removeEntry(id, entry);
                return;
            }

            if (entry.closing) return;
            entry.closing = true;
            cancelTimeout(entry.timer);
            entry.timer = null;
            entry.card.inert = true;


            entry.card.addEventListener('animationend', event => {
                if (event.target === entry.card && event.animationName === 'sv-toast-out') {
                    removeEntry(id, entry);
                }
            });
            entry.exitTimer = scheduleTimeout(() => removeEntry(id, entry), 360);
            entry.card.classList.add('is-leaving');
        }
        function show(options = {}) {
            if (typeof options === 'string') options = { message: options };
            if (!options || typeof options !== 'object') return null;
            const type = Object.hasOwn(defaults, options.type) ? options.type : 'info';
            const meta = defaults[type];
            const id = options.id == null ? 'sv-toast-' + (++sequence) : String(options.id);
            const duration = typeof options.duration === 'number' && Number.isFinite(options.duration)
                && options.duration >= 0 ? Math.min(options.duration, 2147483647) : meta.duration;
            const title = String(options.title || meta.title).slice(0, 160);
            const message = String(options.message ?? '').slice(0, 2000);
            dismiss(id, false);
            if (active.size >= 4) {
                const oldest = [...active.entries()].find(([, item]) => item.card.dataset.type !== 'pending');
                dismiss(oldest ? oldest[0] : active.keys().next().value, false);
            }
            const card = document.createElement('div');
            card.className = 'sv-toast-card';
            card.dataset.type = type;
            const icon = document.createElement('span');
            icon.className = 'sv-toast-icon';
            icon.setAttribute('aria-hidden', 'true');
            if (meta.icon === 'spinner') {
                const spinner = document.createElement('span'); spinner.className = 'sv-toast-spinner'; icon.append(spinner);
            } else if (type === 'success' || type === 'error') icon.append(svgIcon(meta.icon));
            else icon.textContent = meta.icon;
            const content = document.createElement('div');
            content.className = 'sv-toast-content';
            content.setAttribute('role', type === 'error' ? 'alert' : 'status');
            content.setAttribute('aria-atomic', 'true');
            const heading = document.createElement('strong');
            heading.className = 'sv-toast-title';
            const description = document.createElement('p');
            description.className = 'sv-toast-message';
            description.hidden = !message;
            content.append(heading, description);
            const close = document.createElement('button');
            close.type = 'button';
            close.className = 'sv-toast-close';
            close.setAttribute('aria-label', "Close alert: " + title);
            close.append(svgIcon('x'));
            close.addEventListener('click', () => {
                if (active.get(id)?.card === card) dismiss(id);
            });
            card.append(icon, content, close);
            const entry = { card, timer: null, exitTimer: null, closing: false, remaining: duration, started: 0 };
            active.set(id, entry);
            $('svToastRegion').append(card);
            heading.textContent = title;
            description.textContent = message;
            const pause = () => {
                if (entry.timer === null) return;
                cancelTimeout(entry.timer); entry.timer = null;
                entry.remaining = Math.max(0, entry.remaining - (performance.now() - entry.started));
            };
            const resume = () => {
                if (!duration || entry.closing || active.get(id) !== entry || entry.timer !== null || card.matches(':hover') || card.contains(document.activeElement)) return;
                entry.started = performance.now();
                entry.timer = scheduleTimeout(() => {
                    if (active.get(id) === entry) dismiss(id);
                }, entry.remaining);
            };
            card.addEventListener('mouseenter', pause);
            card.addEventListener('mouseleave', resume);
            card.addEventListener('focusin', pause);
            card.addEventListener('focusout', () => queueMicrotask(resume));
            resume();
            return id;
        }
        show.dismiss = dismiss;
        show.clear = () => [...active.keys()].forEach(dismiss);
        return show;
    })();
    function toast(msg, type = 'info', title) {
        return notifyToast({ title, message: msg, type });
    }
    window.notifyToast = notifyToast;

    // Transfer status notifications
    // On-chain confirmation required
    function notifyTransaction({ id, status, message } = {}) {
        const states = {
            pending: { type: 'pending', title: "Awaiting approval", message: "Review and approve the operation in your wallet" },
            submitted: { type: 'pending', title: "Transaction submitted", message: "Waiting for confirmation from the Solana network" },
            confirmed: { type: 'success', title: "Transfer confirmed", message: "The operation has been successfully confirmed on the network" },
            failed: { type: 'error', title: "Transfer failed", message: "Unable to complete the operation" },
            cancelled: { type: 'warning', title: "Operation cancelled", message: "The transfer request has been cancelled" },
            unverified: { type: 'warning', title: "Confirmation pending", message: "The result could not be verified. Check the signature before submitting again" }
        };
        if (!Object.hasOwn(states, status) || typeof id !== 'string' || !id.trim()) return null;
        const state = states[status];
        const notice = { ...state, message: typeof message === 'string' && message.trim() ? message : state.message };
        const toastId = notifyToast({ ...notice, id: 'transfer:' + id });
        if (['confirmed', 'failed', 'cancelled', 'unverified'].includes(status)) {
            addNotification({ id: 'transfer:' + id, title: notice.title, message: notice.message, type: 'transfer', read: false });
        }
        return toastId;
    }
    window.SolventifyToast = Object.freeze({
        show: notifyToast, dismiss: notifyToast.dismiss, clear: notifyToast.clear, transaction: notifyTransaction
    });

    const HEADER_POPOVERS = { walletModal: 'connect', shareModal: 'shareOpen', notificationsModal: 'notificationsOpen' };
    let activeHeaderPopover = null;
    function placeHeaderPopover(id) {
        const panel = $(id), trigger = $(HEADER_POPOVERS[id]);
        if (panel.hidden) return;
        const rect = trigger.getBoundingClientRect(), viewportWidth = document.documentElement.clientWidth;
        const gap = 10, margin = 10, width = panel.offsetWidth;
        const top = rect.bottom + gap;
        const preferredLeft = id === 'walletModal' ? rect.right - width : rect.left + (rect.width - width) / 2;
        const left = Math.max(margin, Math.min(preferredLeft, viewportWidth - width - margin));
        const arrow = Math.max(15, Math.min(width - 15, rect.left + rect.width / 2 - left));
        panel.style.left = left + 'px';
        panel.style.top = top + 'px';
        panel.style.setProperty('--popover-arrow', arrow + 'px');
        panel.style.setProperty('--popover-height', Math.max(40, window.innerHeight - top - margin) + 'px');
    }
    function closeHeaderPopover(id = activeHeaderPopover, restoreFocus = false) {
        if (!id || !HEADER_POPOVERS[id]) return;
        $(id).hidden = true;
        const trigger = $(HEADER_POPOVERS[id]);
        trigger.setAttribute('aria-expanded', 'false');
        if (activeHeaderPopover === id) activeHeaderPopover = null;
        if (restoreFocus) trigger.focus({ preventScroll: true });
    }
    function openHeaderPopover(id) {
        if (activeHeaderPopover && activeHeaderPopover !== id) closeHeaderPopover(activeHeaderPopover);
        const panel = $(id), trigger = $(HEADER_POPOVERS[id]);
        if (id === 'walletModal') {
            setWalletMessage('');
            panel.querySelectorAll('[data-wallet]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.wallet === wallet)));
        } else if (id === 'shareModal') {
            $('shareFeedback').hidden = true;
            $('shareManualWrap').hidden = true;
            $('shareManual').value = '';
        } else if (id === 'notificationsModal') {
            renderNotifications();
        }
        panel.hidden = false;
        activeHeaderPopover = id;
        trigger.setAttribute('aria-expanded', 'true');
        placeHeaderPopover(id);
        const first = panel.querySelector(id === 'walletModal' ? '[aria-pressed="true"]' : id === 'shareModal' ? 'a[href]' : '.close')
            || panel.querySelector(id === 'walletModal' ? '[data-wallet]' : 'button');
        first?.focus({ preventScroll: true });
    }
    function toggleHeaderPopover(id) {
        if (activeHeaderPopover === id) closeHeaderPopover(id, true);
        else openHeaderPopover(id);
    }
    listen(document, 'pointerdown', e => {
        if (!activeHeaderPopover) return;
        const id = activeHeaderPopover;
        if (!$(id).contains(e.target) && !$(HEADER_POPOVERS[id]).contains(e.target)) closeHeaderPopover(id);
    });
    listen(document, 'focusin', e => {
        if (!activeHeaderPopover) return;
        const id = activeHeaderPopover;
        if (!$(id).contains(e.target) && !$(HEADER_POPOVERS[id]).contains(e.target)) closeHeaderPopover(id);
    });
    listen(document, 'keydown', e => {
        if (e.key === 'Escape' && activeHeaderPopover) {
            e.preventDefault();
            closeHeaderPopover(activeHeaderPopover, true);
        }
    });
    const repositionHeaderPopover = () => { if (activeHeaderPopover) placeHeaderPopover(activeHeaderPopover); };
    listen(window, 'resize', repositionHeaderPopover);
    listen(window, 'scroll', repositionHeaderPopover, { passive: true, capture: true });
    listen(window.visualViewport, 'resize', repositionHeaderPopover);
    function openModal(id) {
        if (HEADER_POPOVERS[id]) { openHeaderPopover(id); return; }
        closeHeaderPopover();
        svSelectClose(); focusBefore = document.activeElement; $(id).hidden = false; enhanceSelects($(id)); $(id).querySelector('button').focus();
    }
    function closeModal(id) {
        if (HEADER_POPOVERS[id]) { closeHeaderPopover(id, true); return; }
        svSelectClose(); $(id).hidden = true; if (id === 'reviewModal') { setStep(1); pending = null; transferGuard.invalidate() } focusBefore?.focus();
    }
    function setStep(n) { [1, 2, 3].forEach(i => { $('s' + i).className = 'step ' + (i === n ? 'active' : i < n ? 'done' : '') }) }
    function showView(id) {
        const wasDrawerOpen = closeMobileMenu(false);
        svSelectClose();
        document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === id)); document.querySelectorAll('.nav [data-view]').forEach(b => { b.classList.toggle('active', b.dataset.view === id); b.setAttribute('aria-current', b.dataset.view === id ? 'page' : 'false') });
        if (id === 'history') renderHistory(); if (id === 'addresses') { renderBook(); bookSyncBridge?.offerRestore(); } if (id === 'security') renderSecurity();
        setTransferMenuExpanded(id === 'send');
        if (id === 'home' || id === 'assets' || id === 'send') renderDashboard();
        enhanceSelects(); updateModeNavigation(); window.scrollTo(0, 0);
        if (wasDrawerOpen) {
            const heading = $(id).querySelector('h1');
            if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
        }
    }
    // Local address book
    const BOOK_TOKENS = ['SOL', 'USDC', 'BOCE', 'ALL'];
    let bookState = emptyBook(), bookSelected = new Set(), editingAddress = null, pickerRow = null, bulkDraft = [];
    let bookStorageAvailable = true;
    function renderBookScope() {
        const note = document.querySelector('#addresses .book-note');
        const description = wallet && bookStore.key
            ? 'Local addresses for ' + formatAddress(walletAddress) + ' on ' + networkName() + '. The allowlist is local and does not change wallet permissions'
            : 'Connect a verified wallet to access its address book. Saved contacts remain in this browser';
        if (note && note.textContent !== description) note.textContent = description;
        const legacy = $('securityLegacy');
        if (legacy) legacy.hidden = !bookStore.legacyRaw();
        if ($('securityMigrate')) $('securityMigrate').disabled = !registrationWallet() || !bookStore.canMigrate();
    }
    function closeScopedBook() {
        bookStore.close();
        bookState = emptyBook(); bookSelected.clear(); editingAddress = null; pickerRow = null; bulkDraft = [];
        bookStorageAvailable = true;
    }
    function openScopedBook() {
        bookState = bookStore.open(APP_CONFIG.network, walletAddress);
        bookStorageAvailable = bookStore.status === 'ready';
        bookSelected.clear(); editingAddress = null; pickerRow = null; bulkDraft = [];
        if (!bookStorageAvailable) toast('The scoped address book cannot be read. Existing stored data has not been changed', 'warning', 'Address book');
        renderBook(); renderBookScope();
    }
    function saveBook(next = bookState) {
        try {
            if (!registrationWallet() || !bookStore.current()) throw new Error('Wallet or local storage changed');
            bookState = bookStore.write(next);
            bookStorageAvailable = true;
            transferGuard.invalidate();
            renderBookScope();
            return true;
        } catch (_) {
            bookState = bookStore.reload(); bookStorageAvailable = bookStore.status === 'ready';
            invalidateAddressRegistration(); closeAccountModals(); renderBook();
            toast('Addresses could not be saved. The stored copy was not overwritten. Review the current wallet and local storage', 'error', 'Address book');
            return false;
        }
    }
    function bookToast(msg) { if (bookStorageAvailable) toast(msg, 'success', 'Address book'); }
    function bookID() { return (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)); }
    function bookEl(tag, text, cls) { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (cls) el.className = cls; return el; }
    function bookButton(name, label, fn, danger = false) { const b = bookEl('button', undefined, 'book-icon-btn' + (danger ? ' danger' : '')); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.append(svgIcon(name)); b.onclick = fn; if (['edit', 'shield', 'trash', 'copy'].includes(name) && bookStore.key) { b.dataset.bookRegistration = 'true'; b.disabled = !bookSyncBridge?.isWalletConnected(); } return b; }
    function bookError(id, message = '') { $(id).textContent = message; $(id).hidden = !message; }
    function compatible(contact, asset) { return contact.currency === 'ALL' || contact.currency === asset; }
    function addressAllowed(address, asset) { return !bookState.enabled || bookState.contacts.some(c => c.address === address && c.white && compatible(c, asset)); }
    function bookFieldErrors(entry, existing, originRequired = false) {
        const knownMints = Object.values(APP_CONFIG.assets ?? {}).map(asset => asset.mint).filter(Boolean);
        return validateAddressFields(entry, existing, { currencies: BOOK_TOKENS, originRequired, knownMints });
    }
    function formatAddress(a) { return a.slice(0, 8) + '…' + a.slice(-7); }
    function visibleBook() {
        const term = $('bookSearch').value.trim().toLowerCase(), currency = $('bookCurrency').value, white = $('bookWhite').value, type = $('bookType').value;
        return bookState.contacts.filter(c => (!currency || c.currency === currency) && (!white || (white === 'yes') === c.white) && (!type || (type === 'universal') === (c.currency === 'ALL')) && (!term || [c.label, c.address, c.origin].some(x => x.toLowerCase().includes(term))));
    }
    function syncBookSelection() {
        const shown = visibleBook(), n = shown.filter(c => bookSelected.has(c.id)).length;
        $('bookSelectAll').checked = !!shown.length && n === shown.length; $('bookSelectAll').indeterminate = n > 0 && n < shown.length;
        $('bookDeleteSelected').disabled = !n || !registrationWallet(); $('bookExport').disabled = !shown.length || !registrationWallet();
        if ($('bookExport').tagName === 'SELECT') svSelectSync($('bookExport'));
        $('bookCount').textContent = shown.length + " of " + bookState.contacts.length + " addresses" + (n ? ' - ' + n + " selected" : '');
    }
    function renderBook() {
        const shown = visibleBook(), root = $('bookRows'); root.replaceChildren();
        $('whiteStatus').classList.toggle('enabled', bookState.enabled);
        $('whiteStatus').lastElementChild.textContent = bookState.enabled ? "Allowlist enabled" : "Allowlist disabled";
        $('bookTableWrap').hidden = !shown.length; $('bookEmpty').hidden = !!shown.length;
        $('bookEmptyTitle').textContent = !wallet ? 'Connect your wallet' : !bookStorageAvailable ? 'Address book unavailable' : bookState.contacts.length ? 'No addresses found' : 'Your address book is empty';
        $('bookEmptyText').textContent = !wallet ? 'Connect to view addresses for your wallet and network' : !bookStorageAvailable ? 'Stored data was preserved. Check local storage before continuing' : bookState.contacts.length ? 'Try other filters or search for a different label' : 'Add an address to select it for future transfers';
        $('bookEmptyAdd').hidden = !wallet || !bookStorageAvailable || !!bookState.contacts.length;
        for (const c of shown) {
            const tr = bookEl('tr'), td = (content, cls) => { const cell = bookEl('td', undefined, cls); if (typeof content === 'string') cell.textContent = content; else cell.append(content); tr.append(cell); return cell };
            const ck = bookEl('input'); ck.type = 'checkbox'; ck.checked = bookSelected.has(c.id); ck.setAttribute('aria-label', "Select " + c.label); ck.onchange = () => { ck.checked ? bookSelected.add(c.id) : bookSelected.delete(c.id); syncBookSelection() }; td(ck);
            td(c.label, 'label-cell');
            const approved = bookEl('span', undefined, c.white ? 'book-approved' : 'book-muted'); if (c.white) approved.append(svgIcon('check'), document.createTextNode(" Included")); else approved.textContent = "Not included"; td(approved);
            const cur = bookEl('span', undefined, 'book-token'); cur.append(svgIcon(({ SOL: 'solana', USDC: 'usdc', BOCE: 'boce', ALL: 'globe' })[c.currency]), document.createTextNode(c.currency === 'ALL' ? 'Universal' : c.currency)); td(cur);
            const addressText = bookEl('span', formatAddress(c.address), 'book-address-text'); addressText.title = c.address; td(addressText);
            td('Solana'); td(c.origin || '—'); td(new Date(c.updated).toLocaleString("en-US", { dateStyle: 'short', timeStyle: 'short' }));
            const acts = bookEl('div', undefined, 'book-row-actions'); acts.append(bookButton('copy', "Copy address for " + c.label, () => copyBookAddress(c.address)), bookButton('edit', "Edit " + c.label, () => openAddressEditor(c)), bookButton('shield', c.white ? "Remove from allowlist" : "Add to allowlist", () => { void toggleBookAllowlist(c); }), bookButton('trash', "Delete " + c.label, () => deleteBook([c.id]), true)); td(acts); root.append(tr);
        }
        syncBookSelection();
    }
    async function copyBookAddress(address) {
        if (!registrationWallet() || !bookStore.current()) return;
        try { if (!navigator.clipboard) throw Error(); await navigator.clipboard.writeText(address); toast("Address copied", 'success', "Copied to clipboard"); }
        catch (e) { const input = bookEl('textarea'); input.value = address; input.style.position = 'fixed'; input.style.left = '-9999px'; document.body.append(input); input.select(); const ok = document.execCommand('copy'); input.remove(); toast(ok ? "Address copied" : "Could not copy. Open Edit to copy the full address", ok ? 'success' : 'error', ok ? "Copied to clipboard" : "Copy failed"); }
    }
    // Check the original state again after an asynchronous confirmation
    function localBookConfirmationSnapshot() {
        let stored;
        try { if (bookStore.key) stored = localStorage.getItem(bookStore.key); } catch (_) { }
        return { key: bookStore.key, epoch: walletOperationVersion, serialized: JSON.stringify(bookState), stored };
    }
    function confirmLocalBookUnchanged(snapshot) {
        if (controllerDisposed || !registrationWallet() || !bookStore.current()) return false;
        const current = localBookConfirmationSnapshot();
        if (current.key !== snapshot.key || current.epoch !== snapshot.epoch || current.serialized !== snapshot.serialized || current.stored !== snapshot.stored) {
            toast("The address book changed. Review the addresses and try again", 'warning', "Address book");
            return false;
        }
        return true;
    }
    async function toggleBookAllowlist(contact) {
        if (!registrationWallet() || !bookStore.current() || !bookState.contacts.includes(contact)) return;
        if (contact.white && bookState.enabled) {
            const snapshot = localBookConfirmationSnapshot();
            const accepted = await confirmAction({
                title: 'Remove from allowlist?',
                message: 'This address will no longer be allowed for transfers while the allowlist is enabled',
                tone: 'warning',
                confirmLabel: 'Remove',
                details: [{ label: 'Label', value: contact.label }, { label: 'Address', value: contact.address }],
                signal: bookLifecycle.signal
            });
            if (!accepted || !confirmLocalBookUnchanged(snapshot) || !bookState.contacts.includes(contact)) return;
        }
        contact.white = !contact.white;
        contact.updated = new Date().toISOString();
        if (!saveBook()) return; renderBook();
        bookToast(contact.white ? "Address added to allowlist" : "Address removed from allowlist");
    }
    async function deleteBook(ids) {
        if (!registrationWallet() || !bookStore.current()) return;
        const selected = new Set(ids);
        const targets = bookState.contacts.filter(contact => selected.has(contact.id));
        if (!targets.length) return;
        const snapshot = localBookConfirmationSnapshot();
        const accepted = await confirmAction({
            title: targets.length === 1 ? 'Delete saved address?' : 'Delete saved addresses?',
            message: 'Remove ' + targets.length + (targets.length === 1 ? ' address' : ' addresses') + ' from this browser',
            tone: 'danger',
            confirmLabel: 'Delete',
            details: targets.length === 1 ? [{ label: 'Label', value: targets[0].label }, { label: 'Address', value: targets[0].address }] : [{ label: 'Selected addresses', value: targets.length }],
            note: 'Your remote backup will remain unchanged until you choose to sync or delete it',
            signal: bookLifecycle.signal
        });
        if (!accepted || !confirmLocalBookUnchanged(snapshot)) return;
        bookState.contacts = bookState.contacts.filter(contact => !selected.has(contact.id));
        selected.forEach(id => bookSelected.delete(id));
        if (!saveBook()) return; renderBook(); bookToast("Addresses deleted");
    }
    function validationField(name, control) {
        return { name, control, visual: svSelectRegistry.get(control)?.button };
    }
    function readAddressEntry() {
        return {
            id: editingAddress, label: $('addressLabel').value, currency: $('addressUniversal').checked ? 'ALL' : $('addressCurrency').value,
            address: $('addressValue').value, origin: $('addressHasOrigin').checked ? $('addressOrigin').value : '', white: $('addressWhite').checked
        };
    }
    function normalizedEntry(entry) {
        return {
            ...entry, id: entry.id || bookID(), label: entry.label.trim(), address: entry.address.trim(),
            origin: entry.origin.trim(), updated: new Date().toISOString()
        };
    }
    const addressValidation = createFormValidation({
        root: $('addressForm'),
        fields: () => [
            validationField('label', $('addressLabel')),
            validationField('currency', $('addressCurrency')),
            validationField('address', $('addressValue')),
            validationField('origin', $('addressOrigin'))
        ],
        errors: () => bookFieldErrors(readAddressEntry(), bookState.contacts, $('addressHasOrigin').checked),
        signal: lifecycle.signal
    });
    function openAddressEditor(c = null) {
        addressRegistrationSession = bookSyncBridge?.captureRegistrationSession() ?? null;
        if (!addressRegistrationSession) return;
        $('bookAddMenu').open = false; editingAddress = c?.id || null; $('addressTitle').textContent = c ? "Edit address" : "Save address";
        $('addressLabel').value = c?.label || ''; $('addressUniversal').checked = c?.currency === 'ALL'; $('addressCurrency').value = c && c.currency !== 'ALL' ? c.currency : token(); $('addressCurrency').disabled = $('addressUniversal').checked;
        $('addressValue').value = c?.address || ''; $('addressHasOrigin').checked = !!c?.origin; $('originWrap').hidden = !$('addressHasOrigin').checked; $('addressOrigin').value = c?.origin || ''; $('addressOrigin').disabled = !$('addressHasOrigin').checked; $('addressOrigin').required = $('addressHasOrigin').checked; $('addressWhite').checked = c?.white || false;
        addressValidation.reset(); bookError('addressError'); openModal('addressModal');
    }
    for (const id of ['addressValue', 'addressCurrency', 'addressUniversal']) {
        listen($(id), id === 'addressValue' ? 'input' : 'change', () => { if (editingAddress) $('addressWhite').checked = false; });
    }
    $('addressUniversal').onchange = () => { $('addressCurrency').disabled = $('addressUniversal').checked; svSelectSync($('addressCurrency')); };
    $('addressHasOrigin').onchange = () => {
        $('originWrap').hidden = !$('addressHasOrigin').checked;
        $('addressOrigin').disabled = !$('addressHasOrigin').checked;
        $('addressOrigin').required = $('addressHasOrigin').checked;
    };
    $('addressForm').onsubmit = e => {
        e.preventDefault();
        if (!addressRegistrationSession || !bookSyncBridge?.requireConnectedWallet(addressRegistrationSession)) return;
        bookError('addressError');
        if (!addressValidation.validate()) return;
        if (!editingAddress && bookState.contacts.length >= BOOK_MAX_CONTACTS) {
            bookError('addressError', "The local address book cannot exceed 1000 addresses"); return;
        }
        const c = normalizedEntry(readAddressEntry());
        const index = bookState.contacts.findIndex(a => a.id === c.id); if (index >= 0) bookState.contacts[index] = c; else bookState.contacts.unshift(c);
        if (!saveBook()) return; addressRegistrationSession = null; addressValidation.reset(); closeModal('addressModal'); renderBook(); bookToast("Address saved");
    };
    let bulkFields = [];
    function freshBulk() { return { key: bookID(), label: '', currency: token(), address: '', white: $('bulkWhiteAll').checked } }
    function bulkEntry(row) { return { label: row.label, currency: row.currency, address: row.address, white: row.white, origin: '' }; }
    function bulkFieldErrors() {
        const errors = {}, next = [...bookState.contacts];
        for (const row of bulkDraft) {
            const entry = bulkEntry(row);
            const entryErrors = bookFieldErrors(entry, next);
            for (const [field, error] of Object.entries(entryErrors)) errors[row.key + ':' + field] = error;
            if (!Object.keys(entryErrors).length) next.push({ ...entry, address: entry.address.trim() });
        }
        return errors;
    }
    const bulkValidation = createFormValidation({
        root: $('bulkAddressModal'),
        fields: () => bulkFields.map(({ name, control }) => validationField(name, control)),
        errors: bulkFieldErrors,
        signal: lifecycle.signal
    });
    function openBulkEditor() {
        bulkRegistrationSession = bookSyncBridge?.captureRegistrationSession() ?? null;
        if (!bulkRegistrationSession) return;
        bulkValidation.reset();
        $('bookAddMenu').open = false; $('bulkWhiteAll').checked = false; bulkDraft = [freshBulk()]; renderBulk(); bookError('bulkError'); openModal('bulkAddressModal');
    }
    function renderBulk() {
        const root = $('bulkAddressRows'); root.replaceChildren();
        bulkFields = [];
        bulkDraft.forEach((c, i) => {
            const r = bookEl('div', undefined, 'bulk-row');
            const field = (name, el) => {
                bulkFields.push({ name: c.key + ':' + name, control: el });
                const div = bookEl('div', undefined, 'book-field'); div.append(el); return div;
            };
            const label = bookEl('input'); label.placeholder = "Label"; label.value = c.label; label.setAttribute('aria-label', "Label " + (i + 1)); label.required = true; label.oninput = () => { c.label = label.value; bookError('bulkError') };
            const select = bookEl('select'); select.setAttribute('aria-label', "Currency " + (i + 1)); for (const item of BOOK_TOKENS) { const o = bookEl('option', item === 'ALL' ? 'Universal' : item); o.value = item; select.append(o) } select.value = c.currency; select.onchange = () => { c.currency = select.value; bookError('bulkError') };
            const address = bookEl('input'); address.placeholder = "Solana address"; address.autocomplete = 'off'; address.autocapitalize = 'none'; address.spellcheck = false; address.required = true; address.value = c.address; address.setAttribute('aria-label', "Address " + (i + 1)); address.oninput = () => { c.address = address.value; bookError('bulkError') };
            const check = bookEl('input'); check.type = 'checkbox'; check.checked = c.white; check.setAttribute('aria-label', "Allowlist row " + (i + 1)); check.onchange = () => { c.white = check.checked; syncBulkWhite() }; const wrap = bookEl('label', undefined, 'book-check'); wrap.append(check);
            const acts = bookEl('div', undefined, 'book-row-actions'); const duplicate = bookButton('copy', "Duplicate row " + (i + 1), () => { if (bulkDraft.length < 100) { bulkDraft.splice(i + 1, 0, { ...c, key: bookID(), address: '' }); renderBulk() } }); duplicate.disabled = bulkDraft.length >= 100; const remove = bookButton('trash', "Remove row " + (i + 1), () => { bulkDraft.splice(i, 1); renderBulk() }, true); remove.disabled = bulkDraft.length === 1; acts.append(duplicate, remove);
            r.append(field('label', label), field('currency', select), field('address', address), bookEl('span', 'Solana', 'bulk-cell-text'), bookEl('span', "Not required", 'bulk-cell-text'), wrap, acts); root.append(r);
        });
        enhanceSelects(root); $('bulkAddRow').disabled = bulkDraft.length >= 100; syncBulkWhite(); bulkValidation.refresh();
    }
    function syncBulkWhite() { const checked = bulkDraft.filter(c => c.white).length; $('bulkWhiteAll').checked = checked === bulkDraft.length; $('bulkWhiteAll').indeterminate = checked > 0 && checked < bulkDraft.length }
    $('bulkWhiteAll').onchange = () => { bulkDraft.forEach(c => c.white = $('bulkWhiteAll').checked); renderBulk() };
    $('bulkAddRow').onclick = () => { if (bulkDraft.length < 100) { bulkDraft.push(freshBulk()); renderBulk() } };
    $('bulkSave').onclick = () => {
        if (!bulkRegistrationSession || !bookSyncBridge?.requireConnectedWallet(bulkRegistrationSession)) return;
        bookError('bulkError');
        if (!bulkValidation.validate()) return;
        if (bookState.contacts.length + bulkDraft.length > BOOK_MAX_CONTACTS) {
            bookError('bulkError', "The local address book cannot exceed 1000 addresses"); return;
        }
        const next = bulkDraft.map(row => normalizedEntry(bulkEntry(row)));
        bookState.contacts.unshift(...next); if (!saveBook()) return; bulkRegistrationSession = null; bulkValidation.reset(); closeModal('bulkAddressModal'); renderBook(); bookToast(next.length + " address(es) saved");
    };
    function openAllowlist() {
        if (!registrationWallet() || !bookStore.current()) { toast('Connect a verified wallet to manage its allowlist', 'warning', 'Address book'); return; }
        $('whiteEnabledInput').checked = bookState.enabled; openModal('whiteSettingsModal');
    }
    $('whiteSettings').onclick = openAllowlist;
    $('whiteSave').onclick = async () => {
        if (!registrationWallet() || !bookStore.current()) return;
        const enabled = $('whiteEnabledInput').checked;
        const snapshot = localBookConfirmationSnapshot();
        if (bookState.enabled && !enabled) {
            const accepted = await confirmAction({ title: 'Disable local allowlist?', message: 'Transfers will no longer be limited to approved contacts for this wallet and network', tone: 'warning', confirmLabel: 'Disable allowlist', signal: bookLifecycle.signal });
            if (!accepted || !confirmLocalBookUnchanged(snapshot)) return;
        }
        bookState.enabled = enabled;
        if (!saveBook()) return;
        closeModal('whiteSettingsModal'); renderBook(); recordSecurity('Allowlist updated', enabled ? 'Local restriction enabled' : 'Local restriction disabled', enabled ? 'success' : 'warning'); bookToast('Settings saved');
    };
    function pickerAssets() {
        if (transferMode === 'manyOne') return [...new Set(rows.map(r => r.asset))];
        return [pickerRow ? rowToken(pickerRow) : token()];
    }
    function openAddressPicker(row) {
        if (!registrationWallet() || !bookStore.current()) { toast('Connect your wallet to access its saved recipients', 'info', 'Address book'); return; }
        pickerRow = row; $('pickerSearch').value = ''; $('pickerOnlyWhite').checked = bookState.enabled; $('pickerOnlyWhite').disabled = bookState.enabled;
        $('pickerDescription').textContent = "Addresses compatible with " + pickerAssets().join(', ') + " on Solana" + (bookState.enabled ? " Allowlist enabled for all assets" : '');
        renderPicker(); openModal('addressPickerModal');
    }
    function renderPicker() {
        const term = $('pickerSearch').value.trim().toLowerCase(), onlyWhite = bookState.enabled || $('pickerOnlyWhite').checked, assets = pickerAssets();
        const seen = new Set();
        const list = bookState.contacts.filter(c => {
            if (term && !c.label.toLowerCase().includes(term) && !c.address.toLowerCase().includes(term)) return false;
            const records = bookState.contacts.filter(other => other.address === c.address);
            if (!assets.every(asset => records.some(other => compatible(other, asset) && (!onlyWhite || other.white)))) return false;
            if (seen.has(c.address)) return false; seen.add(c.address); return true;
        });
        const root = $('pickerList'); root.replaceChildren();
        if (!list.length) { const msg = bookEl('div', undefined, 'book-empty'); msg.append(svgIcon('book'), bookEl('strong', "No compatible addresses"), bookEl('p', "Save a universal address or an address compatible with all selected assets")); root.append(msg); return }
        for (const c of list) {
            const b = bookEl('button', undefined, 'picker-item'); b.type = 'button'; const info = bookEl('div', undefined, 'picker-label'); info.append(bookEl('strong', c.label), bookEl('small', c.address)); b.append(svgIcon('book'), info);
            if (assets.every(a => bookState.contacts.some(other => other.address === c.address && compatible(other, a) && other.white))) { const white = bookEl('span', undefined, 'book-approved'); white.append(svgIcon('check')); white.title = "Included in allowlist"; b.append(white) } b.append(svgIcon('right'));
            b.onclick = () => { if (!registrationWallet() || !bookStore.current() || !bookState.contacts.includes(c)) return; const r = pickerRow, shared = transferMode === 'manyOne' && r === currentDraft().recipient; if (!r || (!shared && !rows.includes(r))) return; const index = rows.indexOf(r); r.address = c.address; closeModal('addressPickerModal'); pickerRow = null; if (shared) { $('sharedRecipientField').replaceChildren(makeAddressField(r, "Shared recipient address")); $('sharedRecipientField').querySelector('input')?.focus(); refresh() } else { renderRows(); $('recipients').children[index]?.querySelector('.address-field-wrap input')?.focus() } toast("Address selected: " + c.label) }; root.append(b);
        }
    }
    $('pickerSearch').oninput = renderPicker; $('pickerOnlyWhite').onchange = renderPicker; $('pickerManage').onclick = () => { closeModal('addressPickerModal'); pickerRow = null; showView('addresses') };
    $('bookAddOne').onclick = () => openAddressEditor(); $('bookEmptyAdd').onclick = () => openAddressEditor(); $('bookAddMany').onclick = openBulkEditor;
    ['bookCurrency', 'bookWhite', 'bookType', 'bookSearch'].forEach(id => $(id).addEventListener(id === 'bookSearch' ? 'input' : 'change', () => { bookSelected.clear(); renderBook() }));
    $('bookSelectAll').onchange = () => { visibleBook().forEach(c => $('bookSelectAll').checked ? bookSelected.add(c.id) : bookSelected.delete(c.id)); renderBook() };
    $('bookDeleteSelected').onclick = () => deleteBook(visibleBook().filter(c => bookSelected.has(c.id)).map(c => c.id));
    // Wallet-gated local registration and optional remote backup
    function registrationWallet() {
        if (controllerDisposed || walletBusy || !wallet || !walletAddress || !validAddress(walletAddress)) return null;
        if (!idleSession?.check() || !walletMonitor?.check() || !bookStore.current()) return null;
        if (bookStore.key === null) return null;
        return { provider: wallet, address: walletAddress };
    }
    function updateBookRegistrationAccess() {
        bookSyncBridge?.updateAddressRegistrationAccess();
        const disabled = !bookSyncBridge?.isWalletConnected();
        document.querySelectorAll('[data-book-registration]').forEach(button => { button.disabled = disabled; });
        if ($('whiteSettings')) $('whiteSettings').disabled = disabled;
        if ($('whiteSave')) $('whiteSave').disabled = disabled;
        if ($('securityAllowlist')) $('securityAllowlist').disabled = disabled;
        if (disabled && $('bookDeleteSelected')) $('bookDeleteSelected').disabled = true;
        if (disabled && $('bookExport')) { $('bookExport').disabled = true; if ($('bookExport').tagName === 'SELECT') svSelectSync($('bookExport')); }
        if ($('securityMigrate')) $('securityMigrate').disabled = disabled || !bookStore.canMigrate();
    }
    bookSyncBridge = setupAddressBookSync({
        apiUrl: import.meta.env.VITE_API_URL || '',
        getStorageKey: () => bookStore.current() ? bookStore.key : null,
        config: APP_CONFIG,
        getWallet: registrationWallet,
        getBook: () => bookState,
        applyBook: next => {
            if (!saveBook(next)) throw new Error('Local storage write failed');
            bookSelected.clear(); renderBook(); refresh();
        },

        notify: (message, type, securityCode) => {
            toast(message, type, 'Address book');

            if (securityCode) {
                recordSecurity(
                    'Wallet signing',
                    message,
                    'warning'
                );
            } else if (type === 'success') {
                recordSecurity(
                    'Address backup',
                    'Backup operation completed',
                    'success'
                );
            } else if (type === 'error') {
                recordSecurity(
                    'Address backup',
                    'Backup operation could not be completed',
                    'warning'
                );
            }
        },

        // notify: (message, type) => {
        //     toast(message, type, 'Address book');
        //     if (type === 'success') recordSecurity('Address backup', 'Backup operation completed', 'success');
        //     else if (type === 'error') recordSecurity('Address backup', 'Backup operation could not be completed', 'warning');
        // },
        syncSelect: select => svSelectSync(select)
    });

    const BOOK_FILE_BYTES = IMPORT_MAX_BYTES;
    const BOOK_MAX_CONTACTS = IMPORT_MAX_CONTACTS;
    let importBusy = false;
    const importSelect = $('bookImport'), importFile = $('bookImportFile');
    if (importSelect && importFile) {
        listen(importSelect, 'change', () => {
            const format = importSelect.value;
            importSelect.value = '';
            svSelectSync(importSelect);
            if (importBusy || !['json', 'csv'].includes(format)) return;
            importRegistrationSession = bookSyncBridge?.captureRegistrationSession() ?? null;
            if (!importRegistrationSession) return;
            importFormat = format;
            importFile.accept = format === 'json' ? '.json,application/json' : '.csv,text/csv';
            importFile.value = '';
            importFile.click();
        });
        listen(importFile, 'change', async () => {
            const file = importFile.files?.[0], session = importRegistrationSession, format = importFormat;
            importRegistrationSession = null;
            importFormat = '';
            importFile.value = '';
            if (importBusy || !file || !session || !bookSyncBridge?.requireConnectedWallet(session)) return;
            const signal = bookLifecycle.signal;
            importBusy = true;
            try {
                if (file.size > BOOK_FILE_BYTES) throw Error("The file exceeds 512 KB");
                if (!['json', 'csv'].includes(format)) throw Error("Select an import format first");
                const text = await file.text();
                if (signal.aborted || !bookSyncBridge?.requireConnectedWallet(session)) return;
                const snapshot = localBookConfirmationSnapshot();
                const config = {
                    network: APP_CONFIG.network, currencies: BOOK_TOKENS,
                    knownMints: Object.values(APP_CONFIG.assets ?? {}).map(asset => asset.mint).filter(Boolean)
                };
                const records = parseAddressImport(text, format, config.network);
                const plan = planAddressImport(records, bookState, config);
                const selected = await reviewAddressImport(plan, signal);
                if (selected === null || signal.aborted || !bookSyncBridge?.requireConnectedWallet(session)) return;
                // Revalidate the same book, wallet, network and storage snapshot before committing.
                if (!confirmLocalBookUnchanged(snapshot)) return;
                const result = applyAddressImport(plan, bookState, selected, APP_CONFIG.network);
                if (!result.added && !result.updated) return;
                if (!saveBook(result.book)) return;
                bookSelected.clear(); renderBook(); refresh();
                const parts = [result.added + " new address(es) imported", result.updated + " updated", result.skipped + " skipped"];
                const needsReview = plan.counts.invalid || plan.counts.conflict || plan.counts.limit;
                toast(parts.join(' '), needsReview ? 'warning' : 'success', "Import completed");
            } catch (error) {
                if (!signal.aborted) toast(error instanceof Error && /^[A-Za-z][A-Za-z0-9 ,:;()._-]{0,165}$/.test(error.message) ? error.message : "Unable to import addresses. Review the file format", 'error', "Address import");
            } finally { importBusy = false; }
        });
    }
    function exportBook(format) {
        if (!registrationWallet() || !bookStore.current()) return;
        const shown = visibleBook(), chosen = shown.filter(c => bookSelected.has(c.id)), data = chosen.length ? chosen : shown;
        if (!data.length || !['json', 'csv'].includes(format)) return;
        let content, mime;
        if (format === 'json') {
            content = JSON.stringify({
                schemaVersion: 1,
                network: APP_CONFIG.network,
                addresses: data.map(c => ({
                    label: c.label, currency: c.currency, address: c.address,
                    network: APP_CONFIG.network, origin: c.origin
                }))
            }, null, 2);
            mime = 'application/json;charset=utf-8';
        } else {
            const escape = value => {
                let s = String(value);
                if (/^\s*[=+\-@]|^[\t\r\n]/.test(s)) s = "'" + s;
                return '"' + s.replace(/"/g, '""') + '"';
            };
            const lines = [["Label", "Currency", "Address", "Network", "Allowlist", "Origin", "Modified"],
            ...data.map(c => [c.label, c.currency === 'ALL' ? 'Universal' : c.currency, c.address, networkLabel(), c.white ? "Yes" : "No", c.origin, c.updated])]
                .map(row => row.map(escape).join(',')).join('\r\n');
            content = '\uFEFF' + lines;
            mime = 'text/csv;charset=utf-8';
        }
        const url = URL.createObjectURL(new Blob([content], { type: mime })), a = bookEl('a');
        a.href = url; a.download = "solventify-addresses" + format;
        document.body.append(a); a.click(); a.remove();
        scheduleTimeout(() => URL.revokeObjectURL(url), 1000);
        toast("The address file download has started", 'success', "Address export");
    }
    const exportControl = $('bookExport');
    if (exportControl?.tagName === 'SELECT') {
        listen(exportControl, 'change', () => {
            const format = exportControl.value;
            exportControl.value = '';
            svSelectSync(exportControl);
            exportBook(format);
        });
    } else if (exportControl) {
        exportControl.onclick = () => exportBook('csv');
    }

    $('asset').onchange = () => {
        drafts.oneMany.asset = token();
        if (transferMode !== 'oneMany') { refresh(); return; }
        const cleared = rows.filter(clearIncompatibleAmount);
        renderRows();
        for (const row of cleared) transferValidation.touch(transferFieldName(row, 'amount'));
    };
    $('add').onclick = addTransferRow; $('clear').onclick = resetTransfer;
    // Persist only the preferred provider and inactivity metadata
    function idlePolicy() {
        return {
            timeoutMs: securityPreferences.idleMinutes === null ? APP_CONFIG.walletIdleTimeoutMs : securityPreferences.idleMinutes * 60000,
            warningMs: securityPreferences.sessionWarning ? SECURITY_CONFIG.warningMs : 0, autoReconnect: securityPreferences.autoReconnect
        };
    }
    idleSession = createIdleSession({
        storageKey: WALLET_KEY, ...idlePolicy(), providers: WALLET_NAMES,
        onEnd: handleIdleEnd, onWarning: renderIdleWarning
    });
    // Connection and signatures use the same registered Wallet Standard instance
    async function connectionWithTimeout(adapter, provider, silent, expectedAddress) {
        const controller = new AbortController();
        let timer;
        let onAbort;
        try {
            return await Promise.race([
                Promise.resolve().then(() => adapter({
                    provider, network: APP_CONFIG.network,
                    silent, expectedAddress, signal: controller.signal
                })),
                new Promise((_, reject) => {
                    onAbort = () => { controller.abort(); reject(new WalletOperationError('UNAVAILABLE')); };
                    lifecycle.signal.addEventListener('abort', onAbort, { once: true });
                    timer = scheduleTimeout(() => {
                        controller.abort(); reject(new WalletOperationError('TIMEOUT'));
                    }, silent ? 8000 : 60000);
                    if (lifecycle.signal.aborted) onAbort();
                })
            ]);
        } finally {
            if (timer !== undefined) cancelTimeout(timer);
            if (onAbort) lifecycle.signal.removeEventListener('abort', onAbort);
        }
    }
    function restoreWalletConnection() {
        const preference = idleSession.getRemembered();
        const provider = preference?.provider;
        // Custom adapters retain their own connection lifecycle
        if (securityPreferences.autoReconnect && provider && !controllerDisposed && !wallet && !walletBusy && typeof INTEGRATION.connectWallet !== 'function') {
            void selectWallet(provider, true);
        }
    }
    function setWalletMessage(message = '') {
        $('walletMessage').textContent = message; $('walletMessage').hidden = !message;
    }
    function setWalletBusy(busy) {
        walletBusy = busy;
        document.querySelectorAll('[data-wallet]').forEach(button => { button.disabled = busy; });
        $('disconnect').disabled = busy;
        updateBookRegistrationAccess();
    }
    function invalidateAddressRegistration() {
        addressRegistrationSession = null;
        bulkRegistrationSession = null;
        importRegistrationSession = null;
        importFormat = '';
        addressValidation.reset(); bulkValidation.reset();
        bookLifecycle.abort(); bookLifecycle = new AbortController();
        transferGuard.invalidate();
        bookSyncBridge?.invalidate();
    }
    function closeAccountModals() {
        for (const id of ['reviewModal', 'addressModal', 'bulkAddressModal', 'whiteSettingsModal', 'addressPickerModal']) {
            if ($(id)?.hidden === false) closeModal(id);
        }
    }
    function clearWalletSession(keepPreference = false) {
        idleSession?.stop(!keepPreference);
        walletMonitor?.dispose(); walletMonitor = null;
        ++accountLoadVersion;
        clearAccountData();
        if (wallet) releaseStandardConnection(wallet);
        wallet = null; walletAddress = null;
        closeScopedBook();
        invalidateAddressRegistration(); closeAccountModals();
        // Unsubmitted drafts must not be reused under another account
        for (const draft of Object.values(drafts)) { draft.rows = [emptyRow()]; draft.recipient = { address: '' }; }
        rows = currentDraft().rows; renderTransferMode(); renderBook(); renderBookScope();
        setConnectLabel("Connect wallet");
        $('disconnect').hidden = true;
        refresh();
        if ($('history').classList.contains('active')) renderHistory();
    }
    function handleIdleEnd(reason) {
        if (controllerDisposed || !wallet) return;
        const context = accountContext();
        const connection = injectedProvider(context.provider);
        const operation = ++walletOperationVersion;
        setWalletBusy(true);
        clearWalletSession(true);
        for (const id of ['reviewModal', 'addressModal', 'bulkAddressModal', 'walletModal']) {
            if ($(id)?.hidden === false) closeModal(id);
        }
        const message = reason === 'inactive'
            ? "Your wallet was disconnected due to inactivity. Reconnect to continue"
            : "Your wallet session changed or was cleared. Reconnect to continue";
        toast(message, 'warning', "Wallet disconnected");
        addNotification({ title: "Wallet disconnected", message, type: 'wallet' });
        recordSecurity("Wallet session ended", message, "warning");
        if (reason !== 'inactive') {
            setWalletBusy(false);
            return;
        }
        // Clear app access immediately, even if the extension does not respond
        void disconnectAdapterWithTimeout(context, connection).catch(() => { }).finally(() => {
            if (!controllerDisposed && operation === walletOperationVersion) setWalletBusy(false);
        });
    }
    async function disconnectAdapterWithTimeout(context, connection) {
        const adapter = INTEGRATION.disconnectWallet || (() => disconnectMessageWallet({ ...context, connection }));
        let timer;
        let onAbort;
        try {
            await Promise.race([
                Promise.resolve().then(() => adapter(context)),
                new Promise((_, reject) => {
                    onAbort = () => reject(new Error("Wallet disconnection cancelled"));
                    lifecycle.signal.addEventListener('abort', onAbort, { once: true });
                    timer = scheduleTimeout(() => reject(new Error("Wallet disconnection timed out")), 5000);
                    if (lifecycle.signal.aborted) onAbort();
                })
            ]);
        } finally {
            if (timer !== undefined) cancelTimeout(timer);
            if (onAbort) lifecycle.signal.removeEventListener('abort', onAbort);
        }
    }
    function monitorLost(issue) {
        if (controllerDisposed || !wallet) return;
        ++walletOperationVersion;
        setWalletBusy(true);
        clearWalletSession();
        setWalletBusy(false);
        const problem = walletIssue(issue);
        toast(problem.message, problem.type, 'Wallet disconnected');
        addNotification({ title: 'Wallet disconnected', message: problem.message, type: 'wallet' });
        recordSecurity('Wallet connection lost', problem.message, 'warning');
    }
    async function selectWallet(provider, silent = false) {
        if (controllerDisposed || walletBusy || !WALLET_NAMES.includes(provider)) return;
        const preference = silent ? idleSession.getRemembered() : null;
        if (silent && preference?.provider !== provider) return;
        if (wallet && !idleSession.check()) return;
        if (wallet === provider && walletAddress) { await refreshAccountData(); closeModal('walletModal'); return; }
        if (wallet && wallet !== provider) { setWalletMessage("Disconnect the current wallet before choosing another"); toast("Disconnect the current wallet before choosing another", 'warning', "Wallet connected"); return; }
        const operation = ++walletOperationVersion;
        const isCurrent = () => !controllerDisposed && operation === walletOperationVersion;
        const connectAdapter = INTEGRATION.connectWallet || connectMessageWallet;
        invalidateAddressRegistration();
        setWalletBusy(true); setWalletMessage('');
        try {
            const result = await connectionWithTimeout(connectAdapter, provider, silent, preference?.address);
            if (!isCurrent()) return;
            if (!result || typeof result.address !== 'string' || !validAddress(result.address)) throw new Error("Invalid wallet address");
            if (silent && (preference.address !== result.address || !idleSession.resume(preference))) {
                releaseStandardConnection(provider);
                idleSession.forgetRemembered(preference);
                recordSecurity('Reconnection blocked', 'Previously authorized account or session changed', 'warning');
                return;
            }
            ++accountLoadVersion; clearAccountData(); wallet = provider; walletAddress = result.address;
            walletSigner(provider, walletAddress, isCurrent).assertCurrent();
            if (!silent && !idleSession.start(provider, walletAddress)) throw new WalletOperationError('UNAVAILABLE');
            walletMonitor = createWalletMonitor({
                provider, address: walletAddress, pollMs: SECURITY_CONFIG.walletPollMs,
                onLost: issue => { if (isCurrent()) monitorLost(issue); }
            });
            if (!walletMonitor.check() || !isCurrent()) return;
            openScopedBook();
            recordSecurity(silent ? 'Wallet reconnected' : 'Wallet connected', 'Active wallet account verified', 'success');
            setConnectLabel(wallet, true); $('disconnect').hidden = false; refresh();
            if (!silent) {
                closeModal('walletModal'); toast(provider + " is now connected to Solventify", 'success', "Wallet connected");
                addNotification({ title: "Wallet connected", message: provider + " is now connected to Solventify", type: 'wallet' });
            }
            setWalletBusy(false); renderBook(); renderBookScope();
            try { await refreshAccountData(); } catch (_) { if (isCurrent()) recordSecurity('Account data unavailable', 'Account data could not be refreshed', 'warning'); }
        } catch (error) {
            if (!isCurrent()) return;
            if (wallet) clearWalletSession();
            else releaseStandardConnection(provider);
            if (silent && preference) idleSession.forgetRemembered(preference);
            const problem = normalizeWalletError(error, navigator.onLine);
            recordSecurity('Wallet connection not completed', problem.message, problem.type === 'info' ? 'info' : 'warning');
            if (!silent) { setWalletMessage(problem.message); toast(problem.message, problem.type, 'Wallet connection'); }
        } finally {
            if (isCurrent()) {
                setWalletBusy(false);
                renderBook(); renderBookScope();
                bookSyncBridge?.offerRestore();
            }
        }
    }
    async function disconnectWallet() {
        if (walletBusy || !wallet) return;
        const context = accountContext();
        const connection = injectedProvider(context.provider);
        const operation = ++walletOperationVersion;
        const isCurrent = () => !controllerDisposed && operation === walletOperationVersion;
        setWalletBusy(true); setWalletMessage('');
        clearWalletSession();
        try {
            await disconnectAdapterWithTimeout(context, connection);
            if (!isCurrent()) return;
            closeModal('walletModal'); toast("The wallet has been disconnected from Solventify", 'success', "Wallet disconnected");
            addNotification({ title: "Wallet disconnected", message: "The wallet has been disconnected from Solventify", type: 'wallet' });
            recordSecurity("Wallet disconnected", "Session ended by the user");
        } catch (_) {
            if (!isCurrent()) return;
            setWalletMessage("Wallet session cleared. Check the wallet extension");
            toast("Solventify cleared its local session. Check the wallet extension", 'warning', "Disconnection incomplete");
        }
        finally { if (isCurrent()) setWalletBusy(false); }
    }
    $('connect').onclick = () => toggleHeaderPopover('walletModal');
    document.querySelectorAll('[data-wallet]').forEach(button => button.onclick = () => selectWallet(button.dataset.wallet));
    $('disconnect').onclick = disconnectWallet;
    if ($('import')) $('import').onclick = () => $('csv').click(); $('csv').onchange = async () => { let file = $('csv').files[0]; if (!file) return; try { if (transferMode !== 'oneMany') throw Error("Import this CSV from the single-asset mode"); if (file.size > APP_CONFIG.maxCsvBytes) throw Error("The file exceeds the size limit"); let lines = (await file.text()).replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim()); if (/^(direcci[oó]n|address|wallet)[,;]/i.test(lines[0] || '')) lines.shift(); if (!lines.length || lines.length > APP_CONFIG.maxTransferRows) throw Error("The CSV must contain between 1 and " + APP_CONFIG.maxTransferRows + " recipients"); let parsed = lines.map((line, i) => { let cells = line.split(line.includes(';') ? ';' : ',').map(x => x.trim().replace(/^"|"$/g, '')); if (cells.length !== 2) throw Error("CSV row " + (i + 1) + ": two columns are required"); const text = normalizeAmountDraft(cells[1], token()); const amount = text === null ? null : amountModelValue(text); if (amount === null || units(amount, token()) === null || units(amount, token()) <= 0n) throw Error("CSV row " + (i + 1) + ": invalid decimal amount"); return { address: cells[0], amount } }); if (wallet && hasBalance(token()) && parsed.reduce((sum, r) => sum + units(r.amount, token()), 0n) > balances[token()]) throw Error("The CSV total exceeds the available balance of " + token()); rows = parsed; currentDraft().rows = rows; renderRows(); toast(rows.length + " recipients. Review the details before continuing", 'success', "CSV imported") } catch (e) { showError(e.message); toast(e.message, 'error', "Unable to import CSV") } finally { $('csv').value = '' } };
    $('review').onclick = reviewTransfer; $('confirm').onclick = confirmTransfer;
    document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => closeModal(b.dataset.close)); document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => b.dataset.view === 'send' ? startNewTransfer() : showView(b.dataset.view)); document.querySelectorAll('.modal-backdrop').forEach(m => m.addEventListener('click', e => { if (e.target === m) closeModal(m.id) })); listen(document, 'keydown', e => { const m = [...document.querySelectorAll('.modal-backdrop')].find(x => !x.hidden); if (!m) return; if (e.key === 'Escape') closeModal(m.id); if (e.key === 'Tab') { const f = [...m.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')].filter(el => !el.closest('[hidden]') && el.getClientRects().length); if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus() } else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus() } } });
    $('transferMenuToggle').onclick = () => {
        if (mobileNavMedia.matches && menuIsOpen()) { setTransferMenuExpanded($('transferMenuItems').hidden); return; }
        if (!$('send').classList.contains('active')) startNewTransfer();
        else setTransferMenuExpanded($('transferMenuItems').hidden);
    };
    document.querySelectorAll('[data-mode]').forEach(button => {
        button.onclick = () => setTransferMode(button.dataset.mode);
    });

    // Session notifications
    let notifications = [];
    let notificationSequence = 0;
    const notificationIcons = { info: 'bell', wallet: 'wallet', transfer: 'transfer', security: 'shield', network: 'globe' };

    function normalizeNotification(source) {
        if (!source || typeof source.title !== 'string' || !source.title.trim()) return null;
        const parsedDate = source.date == null ? Date.now() : new Date(source.date).getTime();
        const id = typeof source.id === 'string' && source.id.trim() ? source.id : 'sv-notification-' + Date.now() + '-' + (++notificationSequence);
        return {
            id,
            title: source.title.trim().slice(0, 160),
            message: typeof source.message === 'string' ? source.message.trim().slice(0, 2000) : '',
            type: Object.hasOwn(notificationIcons, source.type) ? source.type : 'info',
            date: Number.isFinite(parsedDate) ? parsedDate : Date.now(),
            read: source.read === true
        };
    }

    function notificationDate(value) {
        return new Intl.DateTimeFormat("en-US", { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
    }

    function renderNotifications() {
        const list = $('notificationList'), scroll = $('notificationScroll');
        const previousScroll = scroll.scrollTop;
        updateNotificationCounter();
        $('notificationEmpty').hidden = notifications.length > 0;
        list.hidden = notifications.length === 0;
        list.replaceChildren();

        for (const item of notifications) {
            const li = document.createElement('li');
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'notification-item' + (item.read ? '' : ' is-unread');
            button.setAttribute('aria-label', item.title + (item.read ? ", read" : ", unread"));

            const icon = document.createElement('span');
            icon.className = 'notification-icon';
            icon.dataset.type = item.type;
            icon.append(svgIcon(notificationIcons[item.type]));

            const detail = document.createElement('span');
            detail.className = 'notification-detail';
            const title = document.createElement('strong');
            title.textContent = item.title;
            detail.append(title);
            if (item.message) {
                const message = document.createElement('span');
                message.className = 'notification-message';
                message.textContent = item.message;
                detail.append(message);
            }
            const time = document.createElement('time');
            time.dateTime = new Date(item.date).toISOString();
            time.textContent = notificationDate(item.date);
            detail.append(time);
            button.append(icon, detail);
            if (!item.read) {
                const dot = document.createElement('span');
                dot.className = 'notification-unread-dot';
                dot.setAttribute('aria-hidden', 'true');
                button.append(dot);
            }
            button.onclick = () => {
                if (item.read) return;
                item.read = true;
                button.classList.remove('is-unread');
                button.setAttribute('aria-label', item.title + ", read");
                button.querySelector('.notification-unread-dot')?.remove();
                updateNotificationCounter();
            };
            li.append(button);
            list.append(li);
        }
        scroll.scrollTop = previousScroll;
    }

    function updateNotificationCounter() {
        const unread = notifications.filter(item => !item.read).length;
        const badge = $('notificationCount');
        badge.hidden = unread === 0;
        badge.textContent = unread > 99 ? '99+' : String(unread);
        $('notificationsOpen').setAttribute('aria-label', unread ? "Notifications: " + unread + " unread" : "Notifications");
        $('notificationSummary').textContent = unread + " unread";
        $('notificationReadAll').disabled = unread === 0;
    }

    function addNotification(source) {
        const item = normalizeNotification(source);
        if (!item) return null;
        const previous = notifications.find(entry => entry.id === item.id);
        if (previous) {
            if (typeof source.read !== 'boolean') item.read = previous.read;
            notifications = notifications.filter(entry => entry.id !== item.id);
        }
        notifications.unshift(item);
        notifications.sort((a, b) => b.date - a.date);
        renderNotifications();
        return item.id;
    }

    function replaceNotifications(items) {
        if (!Array.isArray(items)) return;
        const ids = new Set();
        notifications = items.map(normalizeNotification).filter(item => item && !ids.has(item.id) && ids.add(item.id));
        notifications.sort((a, b) => b.date - a.date);
        renderNotifications();
    }

    function markAllNotificationsRead() {
        notifications.forEach(item => { item.read = true; });
        renderNotifications();
        if (!$('notificationsModal').hidden) $('notificationScroll').focus({ preventScroll: true });
    }

    window.SolventifyNotifications = Object.freeze({
        push: addNotification,
        replace: replaceNotifications,
        markAllRead: markAllNotificationsRead,
        getAll: () => notifications.map(item => ({ ...item }))
    });
    $('notificationsOpen').onclick = () => toggleHeaderPopover('notificationsModal');
    $('notificationReadAll').onclick = markAllNotificationsRead;
    renderNotifications();

    // Read-only RPC checks
    function setRpcState(next) {
        const previous = rpcState;
        rpcState = next;
        if (previous !== next && ['wrongNetwork', 'unavailable', 'invalidConfig'].includes(next)) recordSecurity('RPC check', RPC_STATUS[next].detail, 'warning');
        const state = RPC_STATUS[next], button = $('rpcStatus');
        button.dataset.state = next;
        $('rpcValue').textContent = state.label;
        button.title = state.detail + " Select to check again";
        button.setAttribute('aria-label', "Check Solana RPC: " + state.label);
        if ($('security').classList.contains('active')) renderSecurity();
    }

    function resolveRpcUrl(raw) {
        if (typeof raw !== 'string' || !raw.trim()) return null;
        const url = new URL(raw.trim(), document.baseURI);
        const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
        if (url.username || url.password || (url.protocol !== 'https:' && !(url.protocol === 'http:' && local))) {
            throw new Error("RPC endpoint not allowed");
        }
        return url.href;
    }

    async function rpcReadOnly(url, method, signal) {
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store',
            redirect: 'error',
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method }),
            signal
        });
        if (!response.ok) throw new Error('RPC HTTP ' + response.status);
        const payload = await response.json();
        if (!payload || payload.jsonrpc !== '2.0' || payload.id !== 1 || payload.error || !Object.hasOwn(payload, 'result')) return null;
        return payload.result;
    }

    async function checkRpcStatus() {
        const version = ++rpcRequestVersion;
        rpcController?.abort();
        rpcController = null;
        if (typeof APP_CONFIG.rpcUrl !== 'string' || !APP_CONFIG.rpcUrl.trim()) { setRpcState('notConfigured'); return; }
        if (!navigator.onLine) { setRpcState('offline'); return; }
        let url;
        try { url = resolveRpcUrl(APP_CONFIG.rpcUrl); }
        catch (_) { setRpcState('invalidConfig'); return; }
        const controller = new AbortController();
        rpcController = controller;
        const timer = scheduleTimeout(() => controller.abort(), APP_CONFIG.rpcTimeoutMs);
        setRpcState('checking');
        try {
            const health = await rpcReadOnly(url, 'getHealth', controller.signal);
            if (version !== rpcRequestVersion) return;
            if (health !== 'ok') { setRpcState('unverified'); return; }
            const expected = String(APP_CONFIG.rpcExpectedGenesisHash || '').trim();
            if (!expected) { setRpcState('available'); return; }
            const genesisHash = await rpcReadOnly(url, 'getGenesisHash', controller.signal);
            if (version !== rpcRequestVersion) return;
            if (typeof genesisHash !== 'string' || !genesisHash) { setRpcState('unverified'); return; }
            setRpcState(genesisHash === expected ? 'verified' : 'wrongNetwork');
        } catch (_) {
            if (version === rpcRequestVersion) setRpcState(navigator.onLine ? 'unavailable' : 'offline');
        } finally {
            cancelTimeout(timer);
            if (version === rpcRequestVersion) rpcController = null;
        }
    }

    $('rpcStatus').onclick = () => { void checkRpcStatus(); };

    let previousOnlineStatus = navigator.onLine;
    function updateConnectionStatus() {
        const online = navigator.onLine;
        if (online !== previousOnlineStatus) {
            addNotification({
                title: online ? "Connection restored" : "Offline",
                message: online ? "The browser is back online" : "The browser reports no Internet connection",
                type: 'network'
            });
            toast(online ? "The browser is back online" : "Check your Internet connection", online ? 'success' : 'warning', online ? "Connection restored" : "Offline");
            recordSecurity(online ? "Connection restored" : "Network offline", online ? "The browser is back online" : "New transfer submission must remain blocked", online ? "success" : "warning");
            previousOnlineStatus = online;
        }
        $('connectionStatus').dataset.state = online ? 'online' : 'offline';
        $('connectionValue').textContent = online ? "Online" : "Offline";
        if ($('security').classList.contains('active')) renderSecurity();
    }
    listen(window, 'online', () => { updateConnectionStatus(); void checkRpcStatus(); });
    listen(window, 'offline', () => { updateConnectionStatus(); void checkRpcStatus(); });
    updateConnectionStatus();
    void checkRpcStatus();
    if (APP_CONFIG.rpcUrl.trim()) {
        scheduleInterval(() => { if (!document.hidden) void checkRpcStatus(); }, Math.max(15000, APP_CONFIG.rpcRefreshMs));
        listen(document, 'visibilitychange', () => { if (!document.hidden) void checkRpcStatus(); });
    }

    // Public sharing links
    const PUBLIC_SHARE_URL = 'https://solventify.bloject.app/';
    const publicUrl = encodeURIComponent(PUBLIC_SHARE_URL);
    const publicTitle = encodeURIComponent("Solventify | Solana Multi-Wallet & Multi-Asset Transfers");
    const shareUrls = {
        x: 'https://twitter.com/intent/tweet?text=' + publicTitle + '&url=' + publicUrl,
        facebook: 'https://www.facebook.com/sharer/sharer.php?u=' + publicUrl,
        telegram: 'https://t.me/share/url?url=' + publicUrl + '&text=' + publicTitle,
        reddit: 'https://www.reddit.com/submit?url=' + publicUrl + '&title=' + publicTitle,
        whatsapp: 'https://wa.me/?text=' + encodeURIComponent("Solventify | Solana Multi-Wallet & Multi-Asset Transfers " + PUBLIC_SHARE_URL)
    };
    document.querySelectorAll('[data-share]').forEach(link => {
        link.href = shareUrls[link.dataset.share];
    });
    $('shareOpen').onclick = () => toggleHeaderPopover('shareModal');
    async function copyShareText(value, message) {
        let copied = false;
        if (navigator.clipboard && window.isSecureContext) {
            try { await navigator.clipboard.writeText(value); copied = true; } catch (_) { }
        }
        if (!copied && activeHeaderPopover !== 'shareModal') return;
        if (!copied) {
            const field = $('shareManual');
            $('shareManualWrap').hidden = false;
            field.value = value;
            field.focus();
            field.select();
            try { copied = document.execCommand('copy'); } catch (_) { }
        }
        $('shareFeedback').hidden = false;
        $('shareFeedback').textContent = copied ? message : "Select and copy the text manually";
        toast(copied ? message : "Select and copy the text manually", copied ? 'success' : 'warning', copied ? "Copied to clipboard" : "Manual copy");
        if (copied) {
            if (document.activeElement === $('shareManual')) $('shareCopyLink').focus();
            $('shareManualWrap').hidden = true;
            $('shareManual').value = '';
        }
    }
    $('shareCopyLink').onclick = () => copyShareText(PUBLIC_SHARE_URL, "Link copied");
    $('shareCopyEmbed').onclick = () => copyShareText(
        '<iframe src="' + PUBLIC_SHARE_URL + '" title="Solventify" width="100%" height="700" loading="lazy" style="border:0"></iframe>',
        "iframe code copied. Its use depends on the website's embedding permissions"
    );

    // Dashboard synchronization
    let portfolioHidden = false;
    const modeNames = { oneMany: "Multi-Wallet", manyOne: "Multi-Asset", manyMany: "Combined Transfer" };
    function goAssetTransfer(asset) {
        setTransferMode('oneMany');
        $('asset').value = asset;
        svSelectSync($('asset')); $('asset').onchange();
    }
    function makePortfolioRow(asset) {
        const row = document.createElement('div'); row.className = 'dash-asset-row';
        const tokenIcon = document.createElement('span'); tokenIcon.className = 'asset-icon ' + asset.toLowerCase();
        tokenIcon.append(svgIcon(ASSET_ICONS[asset]));
        const name = document.createElement('div'); name.className = 'dash-asset-name';
        const title = document.createElement('strong'); title.textContent = ASSET_NAMES[asset];
        const sub = document.createElement('small'); sub.textContent = wallet && hasBalance(asset) ? "Available balance" : "Balance unavailable";
        name.append(title, sub);
        const value = document.createElement('span'); value.className = 'dash-asset-value';
        value.textContent = portfolioHidden && wallet && hasBalance(asset) ? '••••' : balanceLabel(asset);
        row.append(tokenIcon, name, value);
        const button = document.createElement('button'); button.type = 'button'; button.className = 'btn';
        button.append(svgIcon('transfer'), document.createTextNode(" Transfer"));
        button.setAttribute('aria-label', "Transfer " + asset); button.onclick = () => goAssetTransfer(asset);
        row.append(button);
        return row;
    }
    function renderDashboard() {
        const connected = Boolean(wallet && walletAddress);
        $('assetsWalletStatus').textContent = connected ? wallet + ' - ' + formatAddress(walletAddress) : "Wallet not connected";
        if ($('dashValuation')) $('dashValuation').textContent = connected && valuationUsd !== null ? (portfolioHidden ? '••••' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(valuationUsd)) : '—';
        if ($('dashBalanceNote')) $('dashBalanceNote').textContent = connected ? (valuationUsd !== null ? "Estimated value of your wallet assets" : "USD valuation unavailable") : "Wallet not connected";

        for (const id of ['assetsPrivacy']) {
            const b = $(id), label = portfolioHidden ? "Show balances" : "Hide balances";
            if (!b) continue;
            b.setAttribute('aria-label', label); b.title = label;
            b.setAttribute('aria-pressed', String(portfolioHidden));
            b.replaceChildren(svgIcon(portfolioHidden ? 'eye-off' : 'eye'));
        }
        $('assetsList').replaceChildren(...ASSETS.map(asset => makePortfolioRow(asset)));
        $('sendBalance').textContent = connected ?
            transferMode === 'oneMany' ? balanceLabel(token()) : Object.values(balances).every(n => typeof n === 'bigint') ? Object.values(balances).filter(n => n > 0n).length + " assets" : '—' : '—';
        $('dashCount').textContent = String(history.length);
        $('dashSends').textContent = String(history.reduce((sum, item) => sum + item.transfers, 0));
        $('dashRecipients').textContent = String(history.reduce((sum, item) => sum + item.count, 0));
        const recent = $('dashRecent'); recent.replaceChildren();
        if (!history.length) {
            const empty = document.createElement('div'); empty.className = 'dash-empty';
            const ic = document.createElement('span'); ic.className = 'dash-quick-icon'; ic.append(svgIcon('history'));
            const msg = document.createElement('div'), title = document.createElement('strong'), description = document.createElement('p');
            title.textContent = "No transfers yet"; description.textContent = "Your confirmed transfers will appear here";
            msg.append(title, description);
            const button = document.createElement('button'); button.className = 'btn btn-small'; button.type = 'button';
            button.append(svgIcon('plus'), document.createTextNode(" Transfer")); button.onclick = startNewTransfer;
            empty.append(ic, msg, button); recent.append(empty); return;
        }
        const head = document.createElement('div'); head.className = 'dash-recent-row dash-recent-head';
        for (const t of ["Operation", "Recipients", "Amount", "Status"]) { const col = document.createElement('span'); col.textContent = t; head.append(col); }
        const list = document.createElement('ul'); list.className = 'dash-recent-list';
        for (const item of history.slice(0, 5)) {
            const row = document.createElement('li'); row.className = 'dash-recent-row';
            const desc = document.createElement('div'), name = document.createElement('strong'), date = document.createElement('small');
            name.textContent = modeNames[item.mode] || TRANSFER_MODES[item.mode].label; date.textContent = item.date; desc.append(name, date);
            const count = document.createElement('span'); count.textContent = item.count + (item.count === 1 ? ' wallet' : ' wallets');
            const total = document.createElement('strong'); total.textContent = item.totals.join(' - ');
            const status = document.createElement('span'); status.className = 'dash-status'; status.textContent = "Confirmed";
            row.append(desc, count, total, status); list.append(row);
        }
        recent.append(head, list);
    }

    for (const id of ['assetsPrivacy']) {
        const button = $(id);
        if (button) button.onclick = () => { portfolioHidden = !portfolioHidden; renderDashboard(); };
    }
    $('newTransferNav').onclick = startNewTransfer;

    document.querySelectorAll('[data-network-label]').forEach(el => { el.textContent = networkLabel(); });
    document.querySelectorAll('[data-network-name]').forEach(el => { el.textContent = '' + networkName(); });
    $('appVersion').textContent = 'V ' + APP_CONFIG.version;
    $('developerLink').href = APP_CONFIG.developerUrl;
    function renderIdleWarning(remaining) {
        const banner = $('securitySessionWarning');
        if (!banner) return;
        banner.hidden = remaining === null;
        if (remaining !== null) {
            const seconds = Math.ceil(remaining / 1000);
            $('securitySessionTime').textContent = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
        }
    }
    function recordSecurity(title, message, tone = 'info') {
        securityActivity.record(title, message, tone);
        if ($('security')?.classList.contains('active')) renderSecurityActivity();
    }
    function renderSecurityActivity() {
        const root = $('securityActivity'); if (!root) return;
        root.replaceChildren();
        const entries = securityActivity.list();
        if (!entries.length) { root.append(bookEl('p', 'No security events in this session', 'security-meta')); return; }
        for (const entry of entries) {
            const item = bookEl('div', undefined, 'security-event'); item.dataset.tone = entry.tone;
            const time = bookEl('time', new Date(entry.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
            time.dateTime = new Date(entry.time).toISOString();
            item.append(bookEl('strong', entry.title), time, bookEl('p', entry.message)); root.append(item);
        }
    }
    function renderSecurityPreferences() {
        const select = $('securityIdleMinutes'); if (!select) return;
        select.value = securityPreferences.idleMinutes === null ? '' : String(securityPreferences.idleMinutes);
        select.options[0].textContent = 'App default (' + Math.round((APP_CONFIG.walletIdleTimeoutMs || 900000) / 60000 * 100) / 100 + ' min)';
        svSelectSync(select);
        $('securityAutoReconnect').checked = securityPreferences.autoReconnect;
        $('securityWarn').checked = securityPreferences.sessionWarning;
        $('securityNewRecipient').checked = securityPreferences.newRecipientWarning;
        renderBookScope();
    }
    function applySecurityPreferences() {
        const selected = $('securityIdleMinutes').value;
        const next = {
            idleMinutes: selected === '' ? null : Number(selected), autoReconnect: $('securityAutoReconnect').checked,
            sessionWarning: $('securityWarn').checked, newRecipientWarning: $('securityNewRecipient').checked
        };
        if (!saveSecurityPreferences(next)) {
            $('securityPreferencesStatus').textContent = 'Preferences could not be saved';
            renderSecurityPreferences(); return;
        }
        securityPreferences = getSecurityPreferences(); idleSession.configure(idlePolicy());
        transferGuard.invalidate(); closeAccountModals();
        $('securityPreferencesStatus').textContent = 'Preferences saved';
        recordSecurity('Security preferences updated', 'Local session preferences changed');
        renderSecurityPreferences();
    }
    async function migrateLegacyBook() {
        if (!registrationWallet() || !bookStore.canMigrate()) { toast('Copy is available only for an empty, newly scoped address book', 'warning', 'Address book'); return; }
        const epoch = walletOperationVersion;
        try {
            const preview = bookStore.previewLegacy();
            const accepted = await confirmAction({
                title: 'Copy previous addresses?', message: 'Copy contacts into this wallet and network. The previous address book will remain unchanged. Allowlist approvals will not be copied',
                confirmLabel: 'Copy addresses', tone: 'warning', signal: bookLifecycle.signal,
                details: [{ label: 'Wallet', value: walletAddress }, { label: 'Network', value: APP_CONFIG.network }, { label: 'Contacts', value: preview.book.contacts.length }]
            });
            if (!accepted || epoch !== walletOperationVersion || !registrationWallet()) return;
            bookState = bookStore.migrate(preview); transferGuard.invalidate(); bookSelected.clear();
            renderBook(); renderBookScope(); refresh(); recordSecurity('Previous contacts copied', 'Contacts copied with allowlist approvals reset', 'success');
            toast('Previous contacts copied. Review your allowlist', 'success', 'Address book');
        } catch (_) { toast('The previous address book could not be copied. Existing data was not changed', 'error', 'Address book'); }
    }
    for (const id of ['securityIdleMinutes', 'securityAutoReconnect', 'securityWarn', 'securityNewRecipient']) listen($(id), 'change', applySecurityPreferences);
    listen($('securityStayConnected'), 'click', event => { if (event.isTrusted) idleSession.renew(); });
    listen($('securityDisconnectNow'), 'click', event => { if (event.isTrusted) void disconnectWallet(); });
    listen($('securityAllowlist'), 'click', openAllowlist);
    listen($('securityMigrate'), 'click', () => { void migrateLegacyBook(); });
    listen($('securityClearActivity'), 'click', () => { securityActivity.clear(); renderSecurityActivity(); });
    listen(window, 'storage', event => {
        if (event.key === SECURITY_CONFIG.storageKey || event.key === null) {
            securityPreferences = getSecurityPreferences(); idleSession.configure(idlePolicy()); transferGuard.invalidate(); closeAccountModals(); renderSecurityPreferences();
        }
        if (bookStore.key && (event.key === bookStore.key || event.key === null)) {
            invalidateAddressRegistration(); closeAccountModals();
            bookState = bookStore.reload(); bookSelected.clear(); bookStorageAvailable = bookStore.status === 'ready';
            renderBook(); renderBookScope(); refresh();
            recordSecurity('Address book changed', 'Local storage changed in another tab. Review your addresses', 'warning');
        }
    });
    $('securityRun').onclick = () => { renderSecurity(); void checkRpcStatus(); };

    // Responsive navigation
    const mobileNavMedia = window.matchMedia('(max-width: 1050px)');
    const appShell = document.querySelector('.shell');
    const appSidebar = $('appSidebar');
    const appWorkspace = document.querySelector('.workspace');
    const mobileNavOpen = $('mobileNavOpen');
    const mobileNavClose = $('mobileNavClose');
    const mobileNavBackdrop = $('mobileNavBackdrop');
    function menuIsOpen() {
        return appShell.classList.contains('drawer-open');
    }
    function openMobileMenu() {
        if (!mobileNavMedia.matches || menuIsOpen()) return;
        closeHeaderPopover();
        svSelectClose();
        appSidebar.inert = false;
        appSidebar.removeAttribute('aria-hidden');
        appSidebar.setAttribute('role', 'dialog');
        appSidebar.setAttribute('aria-modal', 'true');
        appShell.classList.add('drawer-open');
        mobileNavBackdrop.hidden = false;
        mobileNavOpen.setAttribute('aria-expanded', 'true');
        appWorkspace.inert = true;
        document.body.classList.add('drawer-scroll-lock');
        mobileNavClose.focus({ preventScroll: true });
    }
    function closeMobileMenu(restoreFocus = true) {
        const wasOpen = menuIsOpen();
        appShell.classList.remove('drawer-open');
        mobileNavBackdrop.hidden = true;
        mobileNavOpen.setAttribute('aria-expanded', 'false');
        appWorkspace.inert = false;
        appSidebar.removeAttribute('role');
        appSidebar.removeAttribute('aria-modal');
        document.body.classList.remove('drawer-scroll-lock');
        if (wasOpen && mobileNavMedia.matches && restoreFocus) mobileNavOpen.focus({ preventScroll: true });
        appSidebar.inert = mobileNavMedia.matches;
        if (mobileNavMedia.matches) appSidebar.setAttribute('aria-hidden', 'true');
        else appSidebar.removeAttribute('aria-hidden');
        return wasOpen;
    }
    mobileNavOpen.addEventListener('click', openMobileMenu);
    mobileNavClose.addEventListener('click', () => closeMobileMenu());
    mobileNavBackdrop.addEventListener('click', () => closeMobileMenu());
    listen(document, 'keydown', event => {
        if (!menuIsOpen()) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            closeMobileMenu();
            return;
        }
        if (event.key !== 'Tab') return;
        const focusable = [...appSidebar.querySelectorAll('button:not(:disabled), a[href]')]
            .filter(el => !el.closest('[hidden]') && el.getClientRects().length);
        const first = focusable[0], last = focusable.at(-1);
        if (!first || !last) return;
        if (event.shiftKey && (document.activeElement === first || !appSidebar.contains(document.activeElement))) {
            event.preventDefault(); last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !appSidebar.contains(document.activeElement))) {
            event.preventDefault(); first.focus();
        }
    });
    listen(mobileNavMedia, 'change', () => {
        const focusWasInSidebar = appSidebar.contains(document.activeElement);
        closeMobileMenu(focusWasInSidebar);
        if (mobileNavMedia.matches && focusWasInSidebar) mobileNavOpen.focus({ preventScroll: true });
    });
    // Support email copy
    $('helpCopyEmail').addEventListener('click', async () => {
        const email = $('helpSupportEmail').querySelector('strong').textContent.trim();
        if (!email) return;
        let copied = false;

        try {
            if (navigator.clipboard && window.isSecureContext) {
                await navigator.clipboard.writeText(email);
                copied = true;
            }
        } catch (_) {
        }

        // Clipboard fallback
        if (!copied) {
            const previousFocus = document.activeElement;
            const field = document.createElement('textarea');
            field.value = email;
            field.readOnly = true;
            field.tabIndex = -1;
            field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;font-size:16px;';
            document.body.append(field);
            try {
                field.focus({ preventScroll: true });
                field.select();
                field.setSelectionRange(0, field.value.length);
                copied = document.execCommand('copy') === true;
            } catch (_) {
                copied = false;
            } finally {
                field.remove();
                if (previousFocus && previousFocus.isConnected) {
                    previousFocus.focus({ preventScroll: true });
                }
            }
        }

        notifyToast({
            id: 'help-copy-email',
            type: copied ? 'success' : 'warning',
            title: copied ? "Email copied" : "Unable to copy",
            message: copied ? email + " has been copied to the clipboard" : "Select and manually copy " + email + ''
        });
    });

    closeMobileMenu(false);
    setConnectLabel('Connect wallet');
    $('disconnect').hidden = true;
    renderTransferMode();
    enhanceSelects();
    updateBookRegistrationAccess();
    showView('home');
    if (document.readyState === 'complete') scheduleTimeout(restoreWalletConnection, 0);
    else listen(window, 'load', restoreWalletConnection, { once: true });

    return () => {
        controllerDisposed = true;
        ++walletOperationVersion;
        idleSession?.dispose();
        walletMonitor?.dispose();
        if (wallet) releaseStandardConnection(wallet);
        transferGuard.invalidate();
        bookStore.close();
        securityActivity.clear();
        invalidateAddressRegistration();
        bookSyncBridge?.dispose();
        bookLifecycle.abort();
        lifecycle.abort();
        ++rpcRequestVersion;
        ++accountLoadVersion;
        rpcController?.abort();
        for (const timer of timers) window.clearTimeout(timer);
        for (const timer of intervals) window.clearInterval(timer);
        svSelectPopup?.remove();
        document.body.classList.remove('drawer-scroll-lock');
        delete window.notifyToast;
        delete window.SolventifyToast;
        delete window.SolventifyNotifications;
    };
}

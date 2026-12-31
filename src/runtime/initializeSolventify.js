import { APP_CONFIG, networkName } from '../config/app'
import { INTEGRATION } from '../config/integration'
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
    let wallet = null, walletAddress = null, valuationUsd = null, walletBusy = false, accountLoadVersion = 0;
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
    // Exact base-unit amounts
    const units = (s, asset = token()) => parseUnits(s, asset);
    const amountString = (n, asset = token()) => formatUnits(n, asset);

    // Available row balance
    function maxAmountForRow(row) {
        const asset = rowToken(row);
        if (!wallet || !walletAddress || !hasBalance(asset)) return null;
        let remaining = balances[asset];
        for (const other of rows) {
            if (other !== row && rowToken(other) === asset) {
                remaining -= units(other.amount, asset) ?? 0n;
            }
        }
        return remaining > 0n ? remaining : 0n;
    }
    function checkAmountEdit(raw, row) {
        const asset = rowToken(row), text = normalizeAmountDraft(raw, asset);
        if (text === null) return { error: "Enter numbers and a single decimal separator only (up to " + decimals[asset] + " decimal places for " + asset + ').' };
        const model = amountModelValue(text);
        const value = model === '' ? 0n : units(model, asset);
        if (value === null) return { error: "Enter a valid decimal amount." };
        const cap = maxAmountForRow(row);
        const previous = units(row.amount, asset) ?? 0n;

        if (cap !== null && value > cap && !(previous > cap && value < previous)) {
            return { error: "The amount exceeds the remaining available balance: " + amountString(cap, asset) + ' ' + asset + '.' };
        }
        return { text, model };
    }
    function makeAmountField(row, i) {
        const wrap = document.createElement('div'); wrap.className = 'amount-field-wrap';
        const input = document.createElement('input');
        input.type = 'text'; input.className = 'field amount'; input.placeholder = '0.00';
        input.value = row.amount; input.inputMode = 'decimal'; input.maxLength = 27;
        input.autocomplete = 'off'; input.spellcheck = false;
        input.dataset.amountRow = String(i);
        input.setAttribute('aria-label', "Amount in row " + (i + 1));
        input.setAttribute('aria-describedby', 'error');
        let lastAccepted = input.value, previousCaret = input.value.length;

        const candidate = data => {
            const start = input.selectionStart ?? input.value.length;
            const end = input.selectionEnd ?? start;
            return input.value.slice(0, start) + data + input.value.slice(end);
        };
        const preventInvalidInsertion = (event, data) => {
            if (typeof data !== 'string') return;
            const result = checkAmountEdit(candidate(data), row);
            if (result.error) { event.preventDefault(); showError(result.error); }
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
                showError(result.error);
                return;
            }
            if (input.value !== result.text) {
                const caret = Math.min(result.text.length, (input.selectionStart ?? result.text.length) + result.text.length - input.value.length);
                input.value = result.text;
                input.setSelectionRange(Math.max(0, caret), Math.max(0, caret));
            }
            lastAccepted = result.text;
            row.amount = result.model;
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
            if (units(text, asset) === null) { showError("Unable to represent the available balance."); return; }
            row.amount = text; input.value = text; lastAccepted = text;
            refresh();
            // Fee estimation pending
            if (APP_CONFIG.assets[asset]?.native) toast("MAX for " + asset + " calculated before fees. Reserve the network fee before signing.", 'warning', "Fee reserve");
        };
        wrap.append(input, max);
        return wrap;
    }
    function syncAmountControls() {
        let warning = '';
        const root = $('recipients');
        root.querySelectorAll('[data-amount-row]').forEach(input => {
            const i = Number(input.dataset.amountRow), row = rows[i];
            if (!row) return;
            const asset = rowToken(row), n = units(row.amount, asset), cap = maxAmountForRow(row);
            const invalid = Boolean(row.amount && (n === null || (cap !== null && n > cap)));
            const message = n === null ? "Invalid amount for " + asset + '.'
                : "Total " + asset + " exceeds the available balance.";
            input.setAttribute('aria-invalid', String(invalid));
            input.setCustomValidity(invalid ? message : '');
            input.title = invalid ? message : "Amount of " + asset + " (up to " + decimals[asset] + " decimal places)";
            if (invalid && !warning) warning = "Row " + (i + 1) + ': ' + message;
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
        return warning;
    }
    function clearIncompatibleAmount(row) {
        if (row.amount && units(row.amount, rowToken(row)) === null) {
            row.amount = '';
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
        const m = TRANSFER_MODES[transferMode], multi = transferMode !== 'oneMany', shared = transferMode === 'manyOne';
        $('modeHeading').textContent = "New transfer";
        $('globalAssetBlock').hidden = multi; $('sharedRecipientBlock').hidden = !shared;
        $('rowHeadingText').textContent = m.rowTitle; $('rowHelp').textContent = m.rowHelp; $('addLabel').textContent = m.add;
        $('recipientHead').className = 'recipient-head' + (shared ? ' mode-many-one' : transferMode === 'manyMany' ? ' mode-many-many' : '');
        const labels = shared ? ["Asset", "Amount", ''] : transferMode === 'manyMany' ? ["Asset", "Solana address", "Amount", ''] : ["Solana address", "Amount", ''];
        $('recipientHead').replaceChildren(...labels.map((l, i) => { const span = document.createElement('span'); span.textContent = l; if (l === "Amount") span.style.textAlign = 'right'; return span }));
        if (shared) { $('sharedRecipientField').replaceChildren(makeAddressField(currentDraft().recipient, "Shared recipient address")) }
        updateModeNavigation(); renderRows();
    }
    function makeAddressField(r, label) {
        const wrap = document.createElement('div'); wrap.className = 'address-field-wrap';
        const addr = document.createElement('input'); addr.className = 'field'; addr.placeholder = "Wallet address"; addr.value = r.address; addr.setAttribute('aria-label', label); addr.autocomplete = 'off'; addr.spellcheck = false; addr.maxLength = 44; addr.title = "Public Solana address"; addr.oninput = () => { r.address = addr.value; refresh() };
        const b = document.createElement('button'); b.type = 'button'; b.className = 'address-picker-trigger'; b.title = "Choose saved address"; b.setAttribute('aria-label', "Choose saved address: " + label); b.append(svgIcon('book')); b.onclick = () => openAddressPicker(r); wrap.append(addr, b); return wrap;
    }
    function makeAssetField(r, i) {
        const wrap = document.createElement('div'); wrap.className = 'mode-token-field'; const select = document.createElement('select'); select.className = 'field'; select.setAttribute('aria-label', "Asset in row " + (i + 1));
        for (const asset of ASSETS) { const o = document.createElement('option'); o.value = asset; o.textContent = ASSET_NAMES[asset]; o.disabled = transferMode === 'manyOne' && rows.some(other => other !== r && other.asset === asset); select.append(o) }
        select.value = r.asset; select.onchange = () => {
            r.asset = select.value;
            const cleared = clearIncompatibleAmount(r);
            renderRows();
            if (cleared) toast("The previous amount had incompatible decimal precision. Enter a new amount for " + r.asset + '.', 'warning', "Incompatible amount");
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
        $('add').disabled = rows.length >= APP_CONFIG.maxTransferRows || (transferMode === 'manyOne' && rows.length >= ASSETS.length); showError(syncAmountControls());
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
    function validate() {
        if (!rows.length || rows.length > APP_CONFIG.maxTransferRows) return "Check the number of transfer rows";
        const seen = new Set(), entries = transferEntries(), totals = totalsByAsset(entries);
        for (const [i, r] of entries.entries()) {
            if (!ASSETS.includes(r.asset)) return "Row " + (i + 1) + ": select a valid asset";
            if (!validAddress(r.address)) return transferMode === 'manyOne' ? "Enter a valid Solana address for the recipient" : "Row " + (i + 1) + ": enter a valid Solana address";
            if (!addressAllowed(r.address, r.asset)) return "Row " + (i + 1) + ": address is not on the allowlist for " + r.asset + '';
            const key = r.asset + '|' + r.address; if (seen.has(key)) return "Row " + (i + 1) + ": duplicate asset/address pair. Combine the amounts"; seen.add(key);
            const n = units(r.amount, r.asset); if (n === null || n <= 0n) return "Row " + (i + 1) + ": enter a positive amount with up to " + decimals[r.asset] + " decimal places";
        }
        for (const [asset, n] of Object.entries(totals)) if (wallet && hasBalance(asset) && n > balances[asset]) return "Total " + asset + " exceeds the available balance";
        return '';
    }
    function reviewTransfer() {
        const err = validate(); if (err) { showError(err); toast(err, 'warning', "Review transfer"); return }
        const entries = transferEntries(), totals = totalsByAsset(entries);
        pending = { mode: transferMode, entries: entries.map(r => ({ ...r })), totals: { ...totals }, count: countRecipients(entries) };
        $('reviewList').replaceChildren(); $('reviewMode').textContent = TRANSFER_MODES[transferMode].label + ' - ' + pending.count + " recipient(s) - " + entries.length + " transfer(s)";
        for (const [i, r] of entries.entries()) { const line = document.createElement('div'); line.className = 'review-row'; const addr = document.createElement('span'); addr.textContent = (i + 1) + '. ' + r.address; const value = document.createElement('b'); value.textContent = r.amount + ' ' + r.asset; line.append(addr, value); $('reviewList').append(line) }
        $('reviewTotal').replaceChildren(...totalLines(totals).map(text => { const el = document.createElement('span'); el.textContent = text; return el })); $('confirm').disabled = true;
        $('reviewNotice').textContent = wallet ? "Fee estimation, signing and submission integration is pending" : "Local draft. Connect your wallet and integrate signing and submission to continue";
        setStep(2); openModal('reviewModal');
        toast("Review the details before signing. Signing and submission are not yet integrated.", 'info', "Transfer prepared");
    }
    function confirmTransfer() {
        // Transaction submission disabled
        if (!pending) return;
        $('confirm').disabled = true;
        $('reviewNotice').textContent = "Signing and submission integration is pending";
        toast("No transaction has been submitted.", 'warning', "Signing and submission unavailable");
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
            pending: { type: 'pending', title: "Awaiting approval", message: "Review and approve the operation in your wallet." },
            submitted: { type: 'pending', title: "Transaction submitted", message: "Waiting for confirmation from the Solana network." },
            confirmed: { type: 'success', title: "Transfer confirmed", message: "The operation has been successfully confirmed on the network." },
            failed: { type: 'error', title: "Transfer failed", message: "Unable to complete the operation." },
            cancelled: { type: 'warning', title: "Operation cancelled", message: "The transfer request has been cancelled." },
            unverified: { type: 'warning', title: "Confirmation pending", message: "The result could not be verified. Check the signature before submitting again." }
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
        svSelectClose(); $(id).hidden = true; if (id === 'reviewModal') { setStep(1); pending = null } focusBefore?.focus();
    }
    function setStep(n) { [1, 2, 3].forEach(i => { $('s' + i).className = 'step ' + (i === n ? 'active' : i < n ? 'done' : '') }) }
    function showView(id) {
        const wasDrawerOpen = closeMobileMenu(false);
        svSelectClose();
        document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === id)); document.querySelectorAll('.nav [data-view]').forEach(b => { b.classList.toggle('active', b.dataset.view === id); b.setAttribute('aria-current', b.dataset.view === id ? 'page' : 'false') });
        if (id === 'history') renderHistory(); if (id === 'addresses') renderBook(); if (id === 'security') renderSecurity();
        setTransferMenuExpanded(id === 'send');
        if (id === 'home' || id === 'assets' || id === 'send') renderDashboard();
        enhanceSelects(); updateModeNavigation(); window.scrollTo(0, 0);
        if (wasDrawerOpen) {
            const heading = $(id).querySelector('h1');
            if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
        }
    }
    // Local address book
    const BOOK_KEY = 'solventify.addressbook.v1';
    const BOOK_TOKENS = ['SOL', 'USDC', 'BOCE', 'ALL'];
    let bookState = { contacts: [], enabled: false }, bookSelected = new Set(), editingAddress = null, pickerRow = null, bulkDraft = [];
    let bookStorageAvailable = true;
    try {
        const stored = JSON.parse(localStorage.getItem(BOOK_KEY) || 'null');
        if (stored && Array.isArray(stored.contacts)) {
            bookState.enabled = stored.enabled === true;
            const ids = new Set();
            bookState.contacts = stored.contacts.filter(c => c && typeof c.id === 'string' && !ids.has(c.id) && ids.add(c.id) && typeof c.label === 'string' && c.label.trim().length >= 4 && c.label.length <= 20 && BOOK_TOKENS.includes(c.currency) && typeof c.address === 'string' && validAddress(c.address)).map(c => ({ id: c.id, label: c.label, address: c.address, currency: c.currency, white: c.white === true, origin: typeof c.origin === 'string' ? c.origin.slice(0, 60) : '', updated: typeof c.updated === 'string' && !isNaN(Date.parse(c.updated)) ? c.updated : new Date().toISOString() }));
        }
    } catch (e) { bookStorageAvailable = false; }
    function saveBook() {
        try { localStorage.setItem(BOOK_KEY, JSON.stringify(bookState)); bookStorageAvailable = true; }
        catch (e) { bookStorageAvailable = false; }
        return bookStorageAvailable;
    }
    function bookToast(msg) { toast(msg + (bookStorageAvailable ? '' : " Storage unavailable; changes only last for this session"), bookStorageAvailable ? 'success' : 'warning', "Address book"); }
    function bookID() { return (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)); }
    function bookEl(tag, text, cls) { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (cls) el.className = cls; return el; }
    function bookButton(name, label, fn, danger = false) { const b = bookEl('button', undefined, 'book-icon-btn' + (danger ? ' danger' : '')); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.append(svgIcon(name)); b.onclick = fn; return b; }
    function bookError(id, message = '') { $(id).textContent = message; $(id).hidden = !message; }
    function compatible(contact, asset) { return contact.currency === 'ALL' || contact.currency === asset; }
    function addressAllowed(address, asset) { return !bookState.enabled || bookState.contacts.some(c => c.address === address && c.white && compatible(c, asset)); }
    function bookValidate(entry, existing) {
        if (entry.label.length < 4 || entry.label.length > 20) return "The label must contain between 4 and 20 characters";
        if (!BOOK_TOKENS.includes(entry.currency)) return "Select a valid currency";
        if (!validAddress(entry.address)) return "Enter a valid public Solana address";
        if (existing.some(c => c.id !== entry.id && c.address === entry.address && (c.currency === entry.currency || c.currency === 'ALL' || entry.currency === 'ALL'))) return "This address is already saved for this currency or as a universal address";
        return '';
    }
    function formatAddress(a) { return a.slice(0, 8) + '…' + a.slice(-7); }
    function visibleBook() {
        const term = $('bookSearch').value.trim().toLowerCase(), currency = $('bookCurrency').value, white = $('bookWhite').value, type = $('bookType').value;
        return bookState.contacts.filter(c => (!currency || c.currency === currency) && (!white || (white === 'yes') === c.white) && (!type || (type === 'universal') === (c.currency === 'ALL')) && (!term || [c.label, c.address, c.origin].some(x => x.toLowerCase().includes(term))));
    }
    function syncBookSelection() {
        const shown = visibleBook(), n = shown.filter(c => bookSelected.has(c.id)).length;
        $('bookSelectAll').checked = !!shown.length && n === shown.length; $('bookSelectAll').indeterminate = n > 0 && n < shown.length;
        $('bookDeleteSelected').disabled = !n; $('bookExport').disabled = !shown.length;
        $('bookCount').textContent = shown.length + " of " + bookState.contacts.length + " addresses" + (n ? ' - ' + n + " selected" : '');
    }
    function renderBook() {
        const shown = visibleBook(), root = $('bookRows'); root.replaceChildren();
        $('whiteStatus').classList.toggle('enabled', bookState.enabled);
        $('whiteStatus').lastElementChild.textContent = bookState.enabled ? "Allowlist enabled" : "Allowlist disabled";
        $('bookTableWrap').hidden = !shown.length; $('bookEmpty').hidden = !!shown.length;
        $('bookEmptyTitle').textContent = bookState.contacts.length ? "No addresses found" : "Your address book is empty";
        $('bookEmptyText').textContent = bookState.contacts.length ? "Try other filters or search for a different label" : "Add an address to select it for future transfers";
        $('bookEmptyAdd').hidden = !!bookState.contacts.length;
        for (const c of shown) {
            const tr = bookEl('tr'), td = (content, cls) => { const cell = bookEl('td', undefined, cls); if (typeof content === 'string') cell.textContent = content; else cell.append(content); tr.append(cell); return cell };
            const ck = bookEl('input'); ck.type = 'checkbox'; ck.checked = bookSelected.has(c.id); ck.setAttribute('aria-label', "Select " + c.label); ck.onchange = () => { ck.checked ? bookSelected.add(c.id) : bookSelected.delete(c.id); syncBookSelection() }; td(ck);
            td(c.label, 'label-cell');
            const approved = bookEl('span', undefined, c.white ? 'book-approved' : 'book-muted'); if (c.white) approved.append(svgIcon('check'), document.createTextNode(" Included")); else approved.textContent = "Not included"; td(approved);
            const cur = bookEl('span', undefined, 'book-token'); cur.append(svgIcon(({ SOL: 'solana', USDC: 'usdc', BOCE: 'boce', ALL: 'globe' })[c.currency]), document.createTextNode(c.currency === 'ALL' ? 'Universal' : c.currency)); td(cur);
            const addressText = bookEl('span', formatAddress(c.address), 'book-address-text'); addressText.title = c.address; td(addressText);
            td('Solana'); td(c.origin || '—'); td(new Date(c.updated).toLocaleString("en-US", { dateStyle: 'short', timeStyle: 'short' }));
            const acts = bookEl('div', undefined, 'book-row-actions'); acts.append(bookButton('copy', "Copy address for " + c.label, () => copyBookAddress(c.address)), bookButton('edit', "Edit " + c.label, () => openAddressEditor(c)), bookButton('shield', c.white ? "Remove from allowlist" : "Add to allowlist", () => { if (c.white && bookState.enabled && !confirm("Remove this address from the allowlist?")) return; c.white = !c.white; c.updated = new Date().toISOString(); saveBook(); renderBook(); bookToast(c.white ? "Address added to allowlist" : "Address removed from allowlist"); }), bookButton('trash', "Delete " + c.label, () => deleteBook([c.id]), true)); td(acts); root.append(tr);
        }
        syncBookSelection();
    }
    async function copyBookAddress(address) {
        try { if (!navigator.clipboard) throw Error(); await navigator.clipboard.writeText(address); toast("Address copied", 'success', "Copied to clipboard"); }
        catch (e) { const input = bookEl('textarea'); input.value = address; input.style.position = 'fixed'; input.style.left = '-9999px'; document.body.append(input); input.select(); const ok = document.execCommand('copy'); input.remove(); toast(ok ? "Address copied" : "Could not copy. Open Edit to copy the full address", ok ? 'success' : 'error', ok ? "Copied to clipboard" : "Copy failed"); }
    }
    function deleteBook(ids) {
        if (!ids.length || !confirm("Delete " + ids.length + " saved address(es)?")) return;
        bookState.contacts = bookState.contacts.filter(c => !ids.includes(c.id)); ids.forEach(id => bookSelected.delete(id)); saveBook(); renderBook(); bookToast("Addresses deleted");
    }
    function openAddressEditor(c = null) {
        $('bookAddMenu').open = false; editingAddress = c?.id || null; $('addressTitle').textContent = c ? "Edit address" : "Save address";
        $('addressLabel').value = c?.label || ''; $('addressUniversal').checked = c?.currency === 'ALL'; $('addressCurrency').value = c && c.currency !== 'ALL' ? c.currency : token(); $('addressCurrency').disabled = $('addressUniversal').checked;
        $('addressValue').value = c?.address || ''; $('addressHasOrigin').checked = !!c?.origin; $('originWrap').hidden = !$('addressHasOrigin').checked; $('addressOrigin').value = c?.origin || ''; $('addressWhite').checked = c?.white || false;
        bookError('addressError'); openModal('addressModal');
    }
    $('addressUniversal').onchange = () => { $('addressCurrency').disabled = $('addressUniversal').checked; svSelectSync($('addressCurrency')); };
    $('addressHasOrigin').onchange = () => { $('originWrap').hidden = !$('addressHasOrigin').checked };
    $('addressForm').onsubmit = e => {
        e.preventDefault();
        const c = { id: editingAddress || bookID(), label: $('addressLabel').value.trim(), currency: $('addressUniversal').checked ? 'ALL' : $('addressCurrency').value, address: $('addressValue').value.trim(), origin: $('addressHasOrigin').checked ? $('addressOrigin').value.trim() : '', white: $('addressWhite').checked, updated: new Date().toISOString() };
        const err = bookValidate(c, bookState.contacts); if (err) { bookError('addressError', err); return }
        const index = bookState.contacts.findIndex(a => a.id === c.id); if (index >= 0) bookState.contacts[index] = c; else bookState.contacts.unshift(c);
        saveBook(); closeModal('addressModal'); renderBook(); bookToast("Address saved");
    };
    function freshBulk() { return { label: '', currency: token(), address: '', white: $('bulkWhiteAll').checked } };
    function openBulkEditor() { $('bookAddMenu').open = false; $('bulkWhiteAll').checked = false; bulkDraft = [freshBulk()]; renderBulk(); bookError('bulkError'); openModal('bulkAddressModal'); }
    function renderBulk() {
        const root = $('bulkAddressRows'); root.replaceChildren();
        bulkDraft.forEach((c, i) => {
            const r = bookEl('div', undefined, 'bulk-row');
            const field = (el) => { const div = bookEl('div', undefined, 'book-field'); div.append(el); return div };
            const label = bookEl('input'); label.placeholder = "Label"; label.maxLength = 20; label.value = c.label; label.setAttribute('aria-label', "Label " + (i + 1)); label.oninput = () => { c.label = label.value; bookError('bulkError') };
            const select = bookEl('select'); select.setAttribute('aria-label', "Currency " + (i + 1)); for (const item of BOOK_TOKENS) { const o = bookEl('option', item === 'ALL' ? 'Universal' : item); o.value = item; select.append(o) } select.value = c.currency; select.onchange = () => { c.currency = select.value; bookError('bulkError') };
            const address = bookEl('input'); address.placeholder = "Solana address"; address.maxLength = 44; address.autocomplete = 'off'; address.spellcheck = false; address.value = c.address; address.setAttribute('aria-label', "Address " + (i + 1)); address.oninput = () => { c.address = address.value; bookError('bulkError') };
            const check = bookEl('input'); check.type = 'checkbox'; check.checked = c.white; check.setAttribute('aria-label', "Allowlist row " + (i + 1)); check.onchange = () => { c.white = check.checked; syncBulkWhite() }; const wrap = bookEl('label', undefined, 'book-check'); wrap.append(check);
            const acts = bookEl('div', undefined, 'book-row-actions'); const duplicate = bookButton('copy', "Duplicate row " + (i + 1), () => { if (bulkDraft.length < 100) { bulkDraft.splice(i + 1, 0, { ...c, address: '' }); renderBulk() } }); duplicate.disabled = bulkDraft.length >= 100; const remove = bookButton('trash', "Remove row " + (i + 1), () => { bulkDraft.splice(i, 1); renderBulk() }, true); remove.disabled = bulkDraft.length === 1; acts.append(duplicate, remove);
            r.append(field(label), field(select), field(address), bookEl('span', 'Solana', 'bulk-cell-text'), bookEl('span', "Not required", 'bulk-cell-text'), wrap, acts); root.append(r);
        });
        enhanceSelects(root); $('bulkAddRow').disabled = bulkDraft.length >= 100; syncBulkWhite();
    }
    function syncBulkWhite() { const checked = bulkDraft.filter(c => c.white).length; $('bulkWhiteAll').checked = checked === bulkDraft.length; $('bulkWhiteAll').indeterminate = checked > 0 && checked < bulkDraft.length }
    $('bulkWhiteAll').onchange = () => { bulkDraft.forEach(c => c.white = $('bulkWhiteAll').checked); renderBulk() };
    $('bulkAddRow').onclick = () => { if (bulkDraft.length < 100) { bulkDraft.push(freshBulk()); renderBulk() } };
    $('bulkSave').onclick = () => {
        const next = [], now = new Date().toISOString();
        for (const [i, c] of bulkDraft.entries()) { const entry = { id: bookID(), label: c.label.trim(), currency: c.currency, address: c.address.trim(), white: c.white, origin: '', updated: now }; const err = bookValidate(entry, [...bookState.contacts, ...next]); if (err) { bookError('bulkError', "Row " + (i + 1) + ': ' + err); return } next.push(entry) }
        bookState.contacts.unshift(...next); saveBook(); closeModal('bulkAddressModal'); renderBook(); bookToast(next.length + " address(es) saved");
    };
    $('whiteSettings').onclick = () => { $('whiteEnabledInput').checked = bookState.enabled; openModal('whiteSettingsModal') };
    $('whiteSave').onclick = () => { bookState.enabled = $('whiteEnabledInput').checked; saveBook(); closeModal('whiteSettingsModal'); renderBook(); bookToast("Settings saved") };
    function pickerAssets() {
        if (transferMode === 'manyOne') return [...new Set(rows.map(r => r.asset))];
        return [pickerRow ? rowToken(pickerRow) : token()];
    }
    function openAddressPicker(row) {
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
            b.onclick = () => { const r = pickerRow, shared = transferMode === 'manyOne' && r === currentDraft().recipient; if (!r || (!shared && !rows.includes(r))) return; const index = rows.indexOf(r); r.address = c.address; closeModal('addressPickerModal'); pickerRow = null; if (shared) { $('sharedRecipientField').replaceChildren(makeAddressField(r, "Shared recipient address")); $('sharedRecipientField').querySelector('input')?.focus(); refresh() } else { renderRows(); $('recipients').children[index]?.querySelector('.address-field-wrap input')?.focus() } toast("Address selected: " + c.label) }; root.append(b);
        }
    }
    $('pickerSearch').oninput = renderPicker; $('pickerOnlyWhite').onchange = renderPicker; $('pickerManage').onclick = () => { closeModal('addressPickerModal'); pickerRow = null; showView('addresses') };
    $('bookAddOne').onclick = () => openAddressEditor(); $('bookEmptyAdd').onclick = () => openAddressEditor(); $('bookAddMany').onclick = openBulkEditor;
    ['bookCurrency', 'bookWhite', 'bookType', 'bookSearch'].forEach(id => $(id).addEventListener(id === 'bookSearch' ? 'input' : 'change', () => { bookSelected.clear(); renderBook() }));
    $('bookSelectAll').onchange = () => { visibleBook().forEach(c => $('bookSelectAll').checked ? bookSelected.add(c.id) : bookSelected.delete(c.id)); renderBook() };
    $('bookDeleteSelected').onclick = () => deleteBook(visibleBook().filter(c => bookSelected.has(c.id)).map(c => c.id));
    $('bookSync').onclick = () => toast("Remote synchronization is not yet available. Your addresses are stored locally");
    $('bookExport').onclick = () => {
        const shown = visibleBook(), chosen = shown.filter(c => bookSelected.has(c.id)), data = chosen.length ? chosen : shown;
        if (!data.length) return;
        const escape = value => { let s = String(value); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"' };
        const lines = [["Label", "Currency", "Address", "Network", "Allowlist", "Origin", "Modified"], ...data.map(c => [c.label, c.currency === 'ALL' ? 'Universal' : c.currency, c.address, 'Solana', c.white ? "Yes" : 'No', c.origin, c.updated])].map(row => row.map(escape).join(',')).join('\r\n');
        const url = URL.createObjectURL(new Blob(['\uFEFF', lines], { type: 'text/csv;charset=utf-8;' })), a = bookEl('a'); a.href = url; a.download = "solventify-addresses.csv"; document.body.append(a); a.click(); a.remove(); scheduleTimeout(() => URL.revokeObjectURL(url), 1000); toast("The CSV file download has started.", 'success', "Address export");
    };

    $('asset').onchange = () => {
        drafts.oneMany.asset = token();
        if (transferMode !== 'oneMany') { refresh(); return; }
        let cleared = false;
        for (const row of rows) if (clearIncompatibleAmount(row)) cleared = true;
        renderRows();
        if (cleared) toast("Amounts with incompatible decimal precision have been cleared. Enter a new amount for " + token() + '.', 'warning', "Incompatible amount");
    };
    $('add').onclick = addTransferRow; $('clear').onclick = resetTransfer;
    function setWalletMessage(message = '') {
        $('walletMessage').textContent = message; $('walletMessage').hidden = !message;
    }
    function setWalletBusy(busy) {
        walletBusy = busy;
        document.querySelectorAll('[data-wallet]').forEach(button => { button.disabled = busy; });
        $('disconnect').disabled = busy;
    }
    async function selectWallet(provider) {
        if (walletBusy) return;
        if (wallet === provider && walletAddress) { await refreshAccountData(); closeModal('walletModal'); return; }
        if (wallet && wallet !== provider) { setWalletMessage("Disconnect the current wallet before choosing another"); toast("Disconnect the current wallet before choosing another.", 'warning', "Wallet connected"); return; }
        if (typeof INTEGRATION.connectWallet !== 'function') {
            setWalletMessage("Wallet connection integration pending"); toast("Wallet connections are not yet integrated.", 'warning', "Wallet unavailable"); return;
        }
        setWalletBusy(true); setWalletMessage('');
        try {
            const result = await INTEGRATION.connectWallet({ provider, network: APP_CONFIG.network });
            if (!result || typeof result.address !== 'string' || !validAddress(result.address)) throw new Error("Invalid wallet address");
            ++accountLoadVersion; clearAccountData(); wallet = provider; walletAddress = result.address;
            setConnectLabel(wallet, true); $('disconnect').hidden = false; refresh();
            closeModal('walletModal'); toast(provider + " is now connected to Solventify.", 'success', "Wallet connected");
            addNotification({ title: "Wallet connected", message: provider + " is now connected to Solventify", type: 'wallet' });
            await refreshAccountData();
        } catch (_) {
            setWalletMessage("Unable to connect the wallet. Check its availability and try again");
            toast("Check its availability and try again.", 'error', "Unable to connect wallet");
        } finally { setWalletBusy(false); }
    }
    async function disconnectWallet() {
        if (walletBusy || !wallet) return;
        setWalletBusy(true); setWalletMessage('');
        try {
            if (typeof INTEGRATION.disconnectWallet !== 'function') {
                setWalletMessage("Adapter disconnection is not yet integrated"); toast("The disconnection adapter is not yet integrated.", 'warning', "Disconnection unavailable"); return;
            }
            await INTEGRATION.disconnectWallet(accountContext());
            ++accountLoadVersion; clearAccountData(); wallet = null; walletAddress = null;
            setConnectLabel("Connect wallet"); $('disconnect').hidden = true; refresh();
            if ($('history').classList.contains('active')) renderHistory();
            closeModal('walletModal'); toast("The wallet has been disconnected from Solventify.", 'success', "Wallet disconnected");
            addNotification({ title: "Wallet disconnected", message: "The wallet has been disconnected from Solventify", type: 'wallet' });
        } catch (_) { setWalletMessage("Unable to disconnect wallet"); toast("Unable to disconnect wallet.", 'error', "Disconnection error"); }
        finally { setWalletBusy(false); }
    }
    $('connect').onclick = () => toggleHeaderPopover('walletModal');
    document.querySelectorAll('[data-wallet]').forEach(button => button.onclick = () => selectWallet(button.dataset.wallet));
    $('disconnect').onclick = disconnectWallet;
    if ($('import')) $('import').onclick = () => $('csv').click(); $('csv').onchange = async () => { let file = $('csv').files[0]; if (!file) return; try { if (transferMode !== 'oneMany') throw Error("Import this CSV from the single-asset mode"); if (file.size > APP_CONFIG.maxCsvBytes) throw Error("The file exceeds the size limit"); let lines = (await file.text()).replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim()); if (/^(direcci[oó]n|address|wallet)[,;]/i.test(lines[0] || '')) lines.shift(); if (!lines.length || lines.length > APP_CONFIG.maxTransferRows) throw Error("The CSV must contain between 1 and " + APP_CONFIG.maxTransferRows + " recipients"); let parsed = lines.map((line, i) => { let cells = line.split(line.includes(';') ? ';' : ',').map(x => x.trim().replace(/^"|"$/g, '')); if (cells.length !== 2) throw Error("CSV row " + (i + 1) + ": two columns are required"); const text = normalizeAmountDraft(cells[1], token()); const amount = text === null ? null : amountModelValue(text); if (amount === null || units(amount, token()) === null || units(amount, token()) <= 0n) throw Error("CSV row " + (i + 1) + ": invalid decimal amount"); return { address: cells[0], amount } }); if (wallet && hasBalance(token()) && parsed.reduce((sum, r) => sum + units(r.amount, token()), 0n) > balances[token()]) throw Error("The CSV total exceeds the available balance of " + token()); rows = parsed; currentDraft().rows = rows; renderRows(); toast(rows.length + " recipients. Review the details before continuing.", 'success', "CSV imported") } catch (e) { showError(e.message); toast(e.message, 'error', "Unable to import CSV") } finally { $('csv').value = '' } };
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
        rpcState = next;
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
            toast(online ? "The browser is back online." : "Check your Internet connection.", online ? 'success' : 'warning', online ? "Connection restored" : "Offline");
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
        toast(copied ? message : "Select and copy the text manually.", copied ? 'success' : 'warning', copied ? "Copied to clipboard" : "Manual copy");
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
            message: copied ? email + " has been copied to the clipboard." : "Select and manually copy " + email + '.'
        });
    });

    closeMobileMenu(false);
    renderTransferMode();
    enhanceSelects();
    showView('home');

    return () => {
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

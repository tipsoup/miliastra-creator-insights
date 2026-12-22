import {
  WINDOW_CMD_SOURCE,
  WINDOW_MSG_SOURCE,
  matchCreatorEndpoint,
  sendRuntimeMessage,
  type WindowCapturedMessage,
  type WindowSyncCommand,
} from './protocol';
import type { ExtensionSettings } from '../core/types';
import { resolveLocale, t } from '../i18n';

let pendingSyncResolve: ((res: { ok: boolean; error?: string; noChange?: boolean }) => void) | null = null;
const LINK_ID = 'mci-inline-dashboard-link';
let linkEnabled = true;
let linkLabel = '数据面板';

function removeInjectedLink(): void {
  document.getElementById(LINK_ID)?.remove();
}

function findBasicDataHeaderRow(): HTMLElement | null {
  const candidates = document.querySelectorAll('div, span, h2, h3, p');
  for (const el of candidates) {
    if (el.children.length > 0) continue;
    const text = (el.textContent || '').trim();
    if (
      text === '基础数据' ||
      text === 'Basic Data' ||
      text === 'Основные данные'
    ) {
      // Walk up to the header row container inside the white card
      let row = el.parentElement;
      if (row && row.parentElement) {
        const parentStyle = window.getComputedStyle(row.parentElement);
        if (parentStyle.display === 'flex' || parentStyle.justifyContent === 'space-between') {
          row = row.parentElement;
        }
      }
      return row;
    }
  }
  return null;
}

function ensureInlineDashboardLink(): void {
  if (!linkEnabled || !window.location.hash.includes('dataAnalysis')) {
    removeInjectedLink();
    return;
  }

  if (document.getElementById(LINK_ID)) return;
  const headerRow = findBasicDataHeaderRow();
  if (!headerRow) return;

  const parentStyle = window.getComputedStyle(headerRow);
  if (parentStyle.display !== 'flex') {
    headerRow.style.display = 'flex';
    headerRow.style.alignItems = 'center';
    headerRow.style.justifyContent = 'space-between';
  }

  const btn = document.createElement('button');
  btn.id = LINK_ID;
  btn.type = 'button';
  btn.style.cssText = [
    'margin-left:auto',
    'display:inline-flex',
    'align-items:center',
    'gap:4px',
    'padding:2px 6px',
    'border:none',
    'background:transparent',
    'color:#3f51b5',
    'font-size:13px',
    'font-weight:500',
    'cursor:pointer',
    'text-decoration:underline',
    'text-underline-offset:3px',
    'transition:opacity 0.15s ease, transform 0.15s ease',
  ].join(';');

  const labelSpan = document.createElement('span');
  labelSpan.textContent = linkLabel;

  const svgNs = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(svgNs, 'svg');
  icon.setAttribute('width', '13');
  icon.setAttribute('height', '13');
  icon.setAttribute('viewBox', '0 0 16 16');
  icon.setAttribute('fill', 'none');
  icon.setAttribute('aria-hidden', 'true');

  const path = document.createElementNS(svgNs, 'path');
  path.setAttribute(
    'd',
    'M9.5 2.5H13.5V6.5M13.5 2.5L7.5 8.5M6.5 3.5H3.5C2.95 3.5 2.5 3.95 2.5 4.5V12.5C2.5 13.05 2.95 13.5 3.5 13.5H11.5C12.05 13.5 12.5 13.05 12.5 12.5V9.5'
  );
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.6');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  icon.appendChild(path);

  btn.appendChild(labelSpan);
  btn.appendChild(icon);

  btn.addEventListener('mouseenter', () => {
    btn.style.opacity = '0.78';
  });
  btn.addEventListener('mouseleave', () => {
    btn.style.opacity = '1';
  });
  btn.addEventListener('click', () => {
    void sendRuntimeMessage({ type: 'OPEN_DASHBOARD', route: '#/overview' });
  });

  headerRow.appendChild(btn);
}

async function syncLinkSettings(): Promise<void> {
  const resp = await sendRuntimeMessage<Pick<ExtensionSettings, 'inPageLinkEnabled' | 'locale'>>({
    type: 'GET_LINK_SETTINGS',
  });
  if (resp.ok && resp.data) {
    linkEnabled = resp.data.inPageLinkEnabled ?? true;
    const loc = resolveLocale(resp.data.locale ?? 'auto');
    linkLabel = t(loc, 'inPageLinkLabel');
  }
  ensureInlineDashboardLink();
}

const mciIsolatedGuard = window as unknown as Record<string, unknown>;
if (!mciIsolatedGuard.__MCI_ISOLATED_INSTALLED__) {
  mciIsolatedGuard.__MCI_ISOLATED_INSTALLED__ = true;

  // Forward MAIN world API responses to background service worker
  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data as WindowCapturedMessage | undefined;
    if (!data || data.source !== WINDOW_MSG_SOURCE) return;

    if (data.kind === 'API_RESPONSE' && data.endpointKind && data.url) {
      if (matchCreatorEndpoint(data.url) !== data.endpointKind) return;
      void sendRuntimeMessage({
        type: 'INGEST_API',
        endpointKind: data.endpointKind,
        url: data.url,
        payload: data.payload,
      });
    } else if (data.kind === 'SYNC_DONE') {
      pendingSyncResolve?.({ ok: true, noChange: Boolean(data.noChange) });
      pendingSyncResolve = null;
    } else if (data.kind === 'SYNC_ERROR') {
      pendingSyncResolve?.({ ok: false, error: data.error || '同步失败' });
      pendingSyncResolve = null;
    }
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'RUN_PAGE_SYNC') {
      const cmd: WindowSyncCommand = {
        source: WINDOW_CMD_SOURCE,
        kind: 'ACTIVE_SYNC_REQUEST',
        uid: msg.uid ?? '',
        region: msg.region ?? 'cn_gf01',
        stageDetailDelayMs: msg.stageDetailDelayMs ?? 600,
        minimalMode: Boolean(msg.minimalMode),
        knownUserTodayStr: msg.knownUserTodayStr,
        knownUserStatsSig: msg.knownUserStatsSig,
        knownStageCount: msg.knownStageCount,
        knownStageFingerprints: msg.knownStageFingerprints,
      };
      const timer = setTimeout(() => {
        if (pendingSyncResolve) {
          pendingSyncResolve({ ok: false, error: '页面同步超时，请确认已登录并刷新页面重试。' });
          pendingSyncResolve = null;
        }
      }, 45000);

      pendingSyncResolve = (res) => {
        clearTimeout(timer);
        sendResponse(res);
      };
      window.postMessage(cmd, window.location.origin);
      return true;
    }
    return false;
  });

  const observer = new MutationObserver(() => {
    ensureInlineDashboardLink();
  });

  const startObserving = (): void => {
    void syncLinkSettings();
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
  };

  window.addEventListener('hashchange', () => {
    void syncLinkSettings();
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserving);
  } else {
    startObserving();
  }
}

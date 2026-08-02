// ==UserScript==
// @name         INTERNET FIELD GUIDE
// @namespace    https://mbparks.com/fieldinstruments
// @version      1.0.0
// @description  A local-first naturalist's notebook for observing, connecting, and archiving the strange internet.
// @author       Michael Parks
// @match        http://*/*
// @match        https://*/*
// @run-at       document-idle
// @grant        GM_registerMenuCommand
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// ==/UserScript==

(async () => {
  'use strict';

  const APP_NAME = 'INTERNET FIELD GUIDE';
  const VERSION = '1.0.0';
  const STORAGE_KEY = 'internet-field-guide:v1';
  const SETTINGS_KEY = 'internet-field-guide:settings:v1';
  const DB_NAME = 'internet-field-guide';
  const DB_VERSION = 1;
  const DB_STATE_STORE = 'archive';
  const DB_BACKUP_STORE = 'backups';
  const BACKUPS_KEY = 'internet-field-guide:backups:v1';
  const GM_MIRROR_LIMIT = 900000;
  const GM_CHUNK_SIZE = 350000;
  const UI_ID = 'ifg-root-host';
  const MARK_ATTR = 'data-ifg-specimen-id';
  const HIGHLIGHT_CLASS = 'ifg-page-highlight';
  const ELEMENT_CLASS = 'ifg-page-element-mark';
  const LENS_LAYER_ID = 'ifg-habitat-lens-layer';
  const SCHEMA_VERSION = 10;
  const ARCHIVE_FORMAT = 'internet-field-guide-archive';
  const ARCHIVE_FORMAT_VERSION = 1;
  const LENS_LAYER_DEFS = {
    controls: { label: 'Controls', color: '#e77c1b' },
    overlays: { label: 'Overlays', color: '#d94f4f' },
    accessibility: { label: 'Accessibility', color: '#7d65d6' },
    external: { label: 'External content', color: '#168f8c' },
    hidden: { label: 'Hidden content', color: '#9a6e37' },
    broken: { label: 'Broken or neglected', color: '#b84545' }
  };

  const TAXONOMY = {
    habitat: ['Personal website', 'Commercial platform', 'Social network', 'Forum', 'Government site', 'Institutional archive', 'Abandoned site', 'Web application', 'Search result', 'E-commerce', 'Machine-generated page', 'Unknown habitat'],
    condition: ['Thriving', 'Maintained', 'Neglected', 'Decaying', 'Abandoned', 'Preserved', 'Resurrected', 'Transitional', 'Hostile', 'Inaccessible'],
    behavior: ['Helpful', 'Playful', 'Deceptive', 'Extractive', 'Defensive', 'Fragile', 'Cooperative', 'Performative', 'Automated', 'Unpredictable'],
    specimenType: ['Interface', 'Interaction', 'Text fragment', 'Image', 'Advertisement', 'Error', 'Community behavior', 'Technical artifact', 'Design pattern', 'Dark pattern', 'Digital folklore', 'Accidental art', 'Dead link', 'Hidden feature', 'Unknown organism'],
    rarity: ['Common', 'Uncommon', 'Rare', 'Extremely rare', 'Possibly unique', 'Insufficient evidence'],
    confidence: ['Low', 'Medium', 'High'],
    fieldMark: ['Eye · Observe again', 'Question · Unresolved', 'Warning · Harmful or misleading', 'Leaf · Healthy practice', 'Fossil · Obsolete technology', 'Paw print · Strange behavior', 'Star · Thoughtful design', 'Bandage · Repaired or improved', 'Ghost · Disappeared', 'Nest · Community activity']
  };

  const FIELD_MARK_ICONS = {
    'Eye · Observe again': '◉',
    'Question · Unresolved': '?',
    'Warning · Harmful or misleading': '△',
    'Leaf · Healthy practice': '⌁',
    'Fossil · Obsolete technology': '◌',
    'Paw print · Strange behavior': '⁙',
    'Star · Thoughtful design': '★',
    'Bandage · Repaired or improved': '+',
    'Ghost · Disappeared': '◇',
    'Nest · Community activity': '⌂'
  };

  const RELATIONSHIP_TYPES = ['Follow-up', 'Similar pattern', 'Same site', 'Earlier version', 'Contradictory evidence', 'Possible source', 'Inspired by', 'Related observation'];
  const EXPEDITION_STATUSES = ['active', 'paused', 'complete'];

  const defaultSettings = {
    theme: 'system',
    drawerOpen: false,
    marksVisible: true,
    tab: 'observe',
    cabinetMode: false,
    sensitiveWarnings: true,
    activeExpeditionId: '',
    lensActive: false,
    lensMode: 'easy',
    lensLabels: true,
    lensOpacity: 0.82,
    lensLayers: { controls: true, overlays: true, accessibility: true, external: true, hidden: false, broken: false },
    intelligenceView: 'overview',
    archivePageSize: 50,
    archivePage: 1,
    workspaceMode: 'easy',
    reducedMotion: false,
    textScale: 1,
    onboardingComplete: false
  };

  let database = null;
  let persistenceQueue = Promise.resolve();
  let persistenceTimer = null;
  let storageStatus = { engine: 'Global Tampermonkey storage', ready: true, migrated: false, lastWriteAt: '', error: '', cacheReady: false, chunkCount: 0 };
  let restorePoints = [];
  database = await openArchiveDatabase();
  let state = await loadState();
  let settings = loadSettings();
  let activeDraft = createCaptureDraft();
  let selectedSpecimenId = null;
  let selectedExpeditionId = null;
  let markElementMode = false;
  let currentUrl = location.href;
  let restoreTimer = null;
  let saveStatusTimer = null;
  let sensitiveWarningAcceptedForUrl = '';
  let lensFindings = [];
  let selectedLensFindingId = '';
  let lensScanTimer = null;
  let lensMutationObserver = null;
  let repairMode = null;
  let annotationStatusSaveTimer = null;
  let lastValidationReport = null;
  let evidenceCaptureBusy = false;
  let selectedSpecimenIds = new Set();
  let duplicateGroups = [];
  let commandPaletteOpen = false;
  let commandQuery = '';
  let undoSnapshot = null;
  let undoTimer = null;

  const host = document.createElement('div');
  host.id = UI_ID;
  host.style.all = 'initial';
  host.style.position = 'fixed';
  host.style.zIndex = '2147483647';
  host.style.pointerEvents = 'none';
  document.documentElement.appendChild(host);
  const root = host.attachShadow({ mode: 'open' });

  const lensLayer = document.createElement('div');
  lensLayer.id = LENS_LAYER_ID;
  lensLayer.setAttribute('aria-hidden', 'true');
  lensLayer.style.cssText = 'position:fixed;inset:0;z-index:2147483645;pointer-events:none;display:none;';
  document.documentElement.appendChild(lensLayer);

  restorePoints = await listRestorePoints();
  if (storageStatus.migrated) persistState();
  recordTrailVisit();
  injectPageStyles();
  render();
  restoreAnnotations();
  installEventHandlers();
  observePageChanges();
  observeSpaNavigation();
  if (settings.lensActive) setTimeout(() => startHabitatLens(false), 250);

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('Open INTERNET FIELD GUIDE', () => setDrawer(true));
    GM_registerMenuCommand('New page note', () => startDraft('page'));
    GM_registerMenuCommand('Export field guide JSON', exportJson);
    GM_registerMenuCommand('Toggle Habitat Lens', toggleHabitatLens);
  }

  function structuredCloneSafe(value) { try { return structuredClone(value); } catch { return JSON.parse(JSON.stringify(value)); } }

  function openArchiveDatabase() {
    return new Promise((resolve) => {
      if (!('indexedDB' in globalThis)) { resolve(null); return; }
      try {
        const request=indexedDB.open(DB_NAME,DB_VERSION);
        request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains(DB_STATE_STORE))db.createObjectStore(DB_STATE_STORE);if(!db.objectStoreNames.contains(DB_BACKUP_STORE))db.createObjectStore(DB_BACKUP_STORE,{keyPath:'id'});};
        request.onsuccess=()=>{storageStatus.cacheReady=true;resolve(request.result);};
        request.onerror=()=>{storageStatus.error=String(request.error||'IndexedDB cache unavailable');resolve(null);};
      } catch (error) {
        storageStatus.error=String(error?.message || error); resolve(null);
      }
    });
  }
  function fallbackBackups() { try { const raw=typeof GM_getValue==='function'?GM_getValue(BACKUPS_KEY,[]):JSON.parse(localStorage.getItem(BACKUPS_KEY)||'[]'); return Array.isArray(raw)?raw:[]; } catch { return []; } }
  function saveFallbackBackups(items) { const clean=items.slice(-8); if(typeof GM_setValue==='function')GM_setValue(BACKUPS_KEY,clean);else localStorage.setItem(BACKUPS_KEY,JSON.stringify(clean)); }
  function idbGet(store,key) { return new Promise((resolve)=>{if(!database){if(store===DB_BACKUP_STORE)resolve(fallbackBackups().find((item)=>item.id===key)||null);else resolve(null);return;}const tx=database.transaction(store,'readonly');const req=tx.objectStore(store).get(key);req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>resolve(null);}); }
  function idbPut(store,value,key) { return new Promise((resolve,reject)=>{if(!database){if(store===DB_BACKUP_STORE){const items=fallbackBackups().filter((item)=>item.id!==value.id);items.push(value);saveFallbackBackups(items);resolve(true);}else resolve(false);return;}const tx=database.transaction(store,'readwrite');const target=tx.objectStore(store);key===undefined?target.put(value):target.put(value,key);tx.oncomplete=()=>resolve(true);tx.onerror=()=>reject(tx.error||new Error('IndexedDB write failed'));}); }
  function idbDelete(store,key) { return new Promise((resolve)=>{if(!database){if(store===DB_BACKUP_STORE){saveFallbackBackups(fallbackBackups().filter((item)=>item.id!==key));resolve(true);}else resolve(false);return;}const tx=database.transaction(store,'readwrite');tx.objectStore(store).delete(key);tx.oncomplete=()=>resolve(true);tx.onerror=()=>resolve(false);}); }
  function idbGetAll(store) { return new Promise((resolve)=>{if(!database){resolve(store===DB_BACKUP_STORE?fallbackBackups():[]);return;}const tx=database.transaction(store,'readonly');const req=tx.objectStore(store).getAll();req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>resolve([]);}); }
  async function listRestorePoints() { return fallbackBackups().sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).slice(0,8); }
  async function createRestorePoint(label='Manual restore point') { const item={id:makeId(),createdAt:new Date().toISOString(),label,state:structuredCloneSafe(state)};const items=fallbackBackups().filter((entry)=>entry.id!==item.id);items.push(item);saveFallbackBackups(items);if(database)idbPut(DB_BACKUP_STORE,item).catch(()=>{});restorePoints=await listRestorePoints();render();showToast('Restore point created.'); }
  async function restoreFromPoint(id) { const point=fallbackBackups().find((item)=>item.id===id) || await idbGet(DB_BACKUP_STORE,id);if(!point?.state)return;if(!confirm(`Restore “${point.label}” from ${formatDateTime(point.createdAt)}? Current unsaved changes will be replaced.`))return;await createRestorePoint('Automatic backup before restore');state=normalizeImportedState(point.state);persistState();selectedSpecimenIds.clear();render();restoreAnnotations();showToast('Archive restored.'); }
  async function deleteRestorePoint(id) { saveFallbackBackups(fallbackBackups().filter((item)=>item.id!==id));if(database)idbDelete(DB_BACKUP_STORE,id).catch(()=>{});restorePoints=await listRestorePoints();render();showToast('Restore point deleted.'); }
  function normalizeImportedState(parsed) { return {schemaVersion:SCHEMA_VERSION,archiveMeta:normalizeArchiveMeta(parsed?.archiveMeta),specimens:Array.isArray(parsed?.specimens)?parsed.specimens.map(normalizeSpecimen):[],pages:normalizePages(parsed?.pages),expeditions:Array.isArray(parsed?.expeditions)?parsed.expeditions.map(normalizeExpedition):[],trailEntries:Array.isArray(parsed?.trailEntries)?parsed.trailEntries.slice(-500):[],customTaxonomy:normalizeCustomTaxonomy(parsed?.customTaxonomy)}; }

  function normalizeArchiveMeta(value = {}) {
    const now = new Date().toISOString();
    return {
      format: ARCHIVE_FORMAT,
      formatVersion: ARCHIVE_FORMAT_VERSION,
      archiveId: String(value.archiveId || makeArchiveId()),
      createdAt: value.createdAt || now,
      updatedAt: value.updatedAt || now,
      lastOpenedWith: VERSION,
      lastSchemaVersion: SCHEMA_VERSION,
      importHistory: Array.isArray(value.importHistory) ? value.importHistory.slice(-25) : []
    };
  }

  function globalStoreGet(key, fallback=null) { try { if(typeof GM_getValue==='function')return GM_getValue(key,fallback);const raw=localStorage.getItem(key);return raw===null?fallback:JSON.parse(raw); } catch { return fallback; } }
  function globalStoreSet(key,value) { if(typeof GM_setValue==='function')GM_setValue(key,value);else localStorage.setItem(key,JSON.stringify(value)); }
  function globalStoreDelete(key) { try { if(typeof GM_deleteValue==='function')GM_deleteValue(key);else if(typeof GM_setValue==='function')GM_setValue(key,'');else localStorage.removeItem(key); } catch {} }
  function globalChunkKey(index) { return `${STORAGE_KEY}:chunk:${index}`; }
  function readGlobalArchive() {
    let raw=globalStoreGet(STORAGE_KEY,null);
    if(typeof raw==='string'){try{raw=JSON.parse(raw)}catch{}}
    if(raw?.storage==='gm-chunks') {
      try { const chunks=[];for(let index=0;index<Number(raw.chunkCount||0);index+=1){const chunk=globalStoreGet(globalChunkKey(index),'');if(typeof chunk!=='string'||!chunk)throw new Error(`Archive chunk ${index+1} is missing.`);chunks.push(chunk);}storageStatus.chunkCount=chunks.length;return JSON.parse(chunks.join('')); } catch(error){storageStatus.error=String(error?.message||error);return null;}
    }
    return raw;
  }
  function writeGlobalArchive(snapshot) {
    const serialized=JSON.stringify(snapshot);const previous=globalStoreGet(STORAGE_KEY,null);const previousCount=Number(previous?.storage==='gm-chunks'?previous.chunkCount:0);
    if(serialized.length<=GM_MIRROR_LIMIT){globalStoreSet(STORAGE_KEY,snapshot);for(let index=0;index<previousCount;index+=1)globalStoreDelete(globalChunkKey(index));storageStatus.chunkCount=0;return;}
    const chunks=[];for(let offset=0;offset<serialized.length;offset+=GM_CHUNK_SIZE)chunks.push(serialized.slice(offset,offset+GM_CHUNK_SIZE));chunks.forEach((chunk,index)=>globalStoreSet(globalChunkKey(index),chunk));for(let index=chunks.length;index<previousCount;index+=1)globalStoreDelete(globalChunkKey(index));globalStoreSet(STORAGE_KEY,{app:APP_NAME,version:VERSION,schemaVersion:SCHEMA_VERSION,storage:'gm-chunks',chunkCount:chunks.length,specimenCount:snapshot.specimens.length,updatedAt:new Date().toISOString()});storageStatus.chunkCount=chunks.length;
  }

  async function loadState() {
    try {
      let parsed = readGlobalArchive();
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.specimens)) {
        parsed = await idbGet(DB_STATE_STORE, 'current');
        if (parsed && typeof parsed === 'object' && Array.isArray(parsed.specimens)) { storageStatus.migrated = true; writeGlobalArchive(parsed); }
      }
      if (parsed && database) idbPut(DB_STATE_STORE, parsed, 'current').catch(()=>{});
      if (parsed && (Number(parsed.schemaVersion || 0) !== SCHEMA_VERSION || !parsed.archiveMeta || parsed.archiveMeta.formatVersion !== ARCHIVE_FORMAT_VERSION)) storageStatus.migrated = true;
      if (!parsed || typeof parsed !== 'object') {
        return { schemaVersion: SCHEMA_VERSION, archiveMeta: normalizeArchiveMeta(), specimens: [], pages: {}, expeditions: [], trailEntries: [], customTaxonomy: emptyCustomTaxonomy() };
      }
      return {
        schemaVersion: SCHEMA_VERSION,
        archiveMeta: normalizeArchiveMeta(parsed.archiveMeta),
        specimens: Array.isArray(parsed.specimens) ? parsed.specimens.map(normalizeSpecimen) : [],
        pages: normalizePages(parsed.pages),
        expeditions: Array.isArray(parsed.expeditions) ? parsed.expeditions.map(normalizeExpedition) : [],
        trailEntries: Array.isArray(parsed.trailEntries) ? parsed.trailEntries.slice(-500) : [],
        customTaxonomy: normalizeCustomTaxonomy(parsed.customTaxonomy)
      };
    } catch (error) {
      console.warn(`${APP_NAME}: could not load archive`, error);
      return { schemaVersion: SCHEMA_VERSION, archiveMeta: normalizeArchiveMeta(), specimens: [], pages: {}, expeditions: [], trailEntries: [], customTaxonomy: emptyCustomTaxonomy() };
    }
  }
  function loadSettings() {
    try {
      const raw = typeof GM_getValue === 'function' ? GM_getValue(SETTINGS_KEY, null) : localStorage.getItem(SETTINGS_KEY);
      const parsed = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {});
      return { ...defaultSettings, ...parsed, lensLayers: { ...defaultSettings.lensLayers, ...(parsed.lensLayers || {}) } };
    } catch {
      return { ...defaultSettings };
    }
  }

  function persistState() {
    state.schemaVersion = SCHEMA_VERSION;
    state.archiveMeta = normalizeArchiveMeta(state.archiveMeta);
    state.archiveMeta.updatedAt = new Date().toISOString();
    state.archiveMeta.lastOpenedWith = VERSION;
    state.archiveMeta.lastSchemaVersion = SCHEMA_VERSION;
    clearTimeout(persistenceTimer);
    persistenceTimer = setTimeout(() => {
      const snapshot = structuredCloneSafe(state);
      persistenceQueue = persistenceQueue.then(async () => {
        try {
          writeGlobalArchive(snapshot);
          if (database) await idbPut(DB_STATE_STORE, snapshot, 'current');
          storageStatus.lastWriteAt = new Date().toISOString(); storageStatus.error = '';
          showSaveStatus('Saved to archive');
        } catch (error) {
          storageStatus.error = String(error?.message || error); console.error(`${APP_NAME}: archive write failed`, error); showSaveStatus('Save failed');
        }
      });
    }, 60);
  }
  function persistSettings() {
    if (typeof GM_setValue === 'function') GM_setValue(SETTINGS_KEY, settings);
    else localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }

  function createDraft(overrides = {}) {
    return {
      id: '',
      annotationType: 'page',
      title: '',
      url: location.href,
      canonicalUrl: getCanonicalUrl(),
      pageTitle: document.title,
      createdAt: '',
      updatedAt: '',
      observation: '',
      interpretation: '',
      confidence: 'Medium',
      alternatives: '',
      questions: '',
      habitat: 'Unknown habitat',
      condition: 'Maintained',
      behavior: 'Unpredictable',
      specimenType: 'Unknown organism',
      rarity: 'Insufficient evidence',
      fieldMark: 'Eye · Observe again',
      revisitOn: '',
      tags: [],
      evidence: [],
      selectedText: '',
      selector: '',
      quotePrefix: '',
      quoteSuffix: '',
      expeditionId: '',
      relationships: [],
      discoveryPath: document.referrer || '',
      discoveryTrailEntryId: '',
      parentSpecimenId: '',
      habitatSurvey: null,
      lensFinding: null,
      selectorCandidates: [],
      textAnchor: null,
      elementAnchor: null,
      annotationStatus: { status: 'unchecked', confidence: 0, method: '', attemptedAt: '', restoredAt: '' },
      externalArchiveUrl: '',
      preservationNotes: '',
      ...overrides
    };
  }

  function createCaptureDraft(overrides = {}) {
    return createDraft({
      expeditionId: settings?.activeExpeditionId || '',
      ...captureDiscoveryContext(),
      ...overrides
    });
  }
  function emptyCustomTaxonomy() {
    return { habitat: [], condition: [], behavior: [], specimenType: [], rarity: [], confidence: [], fieldMark: [] };
  }

  function normalizeCustomTaxonomy(value) {
    const output = emptyCustomTaxonomy();
    Object.keys(output).forEach((key) => {
      output[key] = [...new Set((Array.isArray(value?.[key]) ? value[key] : []).map((item) => String(item || '').trim()).filter(Boolean))].slice(0, 120);
    });
    return output;
  }

  function mergeCustomTaxonomy(current, incoming) {
    const a=normalizeCustomTaxonomy(current), b=normalizeCustomTaxonomy(incoming); const out=emptyCustomTaxonomy(); Object.keys(out).forEach((key)=>out[key]=[...new Set([...a[key],...b[key]])]); return out;
  }

  function taxonomyOptions(key) {
    return [...new Set([...(TAXONOMY[key] || []), ...(state.customTaxonomy?.[key] || [])])];
  }

  function taxonomyLabel(key) {
    return ({ habitat: 'Habitat', condition: 'Condition', behavior: 'Behavior', specimenType: 'Specimen type', rarity: 'Rarity', confidence: 'Confidence', fieldMark: 'Field mark' })[key] || key;
  }

  function normalizeSpecimen(item) {
    const base = createDraft();
    return {
      ...base,
      ...item,
      tags: Array.isArray(item?.tags) ? item.tags : [],
      evidence: Array.isArray(item?.evidence) ? item.evidence.map(normalizeEvidence) : [],
      relationships: Array.isArray(item?.relationships) ? item.relationships.filter((link) => link && link.targetId) : [],
      selectorCandidates: Array.isArray(item?.selectorCandidates) && item.selectorCandidates.length ? item.selectorCandidates : (item?.selector ? [item.selector] : []),
      textAnchor: item?.textAnchor || (item?.selectedText ? { exact: item.selectedText, prefix: item.quotePrefix || '', suffix: item.quoteSuffix || '', normalized: normalizeAnchorText(item.selectedText) } : null),
      elementAnchor: item?.elementAnchor || null,
      annotationStatus: { status: 'unchecked', confidence: 0, method: '', attemptedAt: '', restoredAt: '', ...(item?.annotationStatus || {}) },
      archived: Boolean(item?.archived)
    };
  }

  function normalizeEvidence(item = {}) {
    const legacyImage = item.dataUrl && !item.kind;
    return {
      id: item.id || makeId(),
      name: String(item.name || (legacyImage ? 'Evidence image' : 'Evidence record')),
      kind: item.kind || (legacyImage ? 'image' : 'document'),
      mime: item.mime || item.type || (legacyImage ? String(item.dataUrl).slice(5, String(item.dataUrl).indexOf(';')) : 'text/plain'),
      size: Number(item.size || evidencePayloadSize(item)),
      createdAt: item.createdAt || new Date().toISOString(),
      sourceUrl: item.sourceUrl || '',
      captureMethod: item.captureMethod || (legacyImage ? 'Attached image' : 'Imported evidence'),
      hash: item.hash || '',
      hashAlgorithm: item.hashAlgorithm || (item.hash ? 'SHA-256' : ''),
      notes: item.notes || '',
      dataUrl: item.dataUrl || '',
      content: item.content || '',
      meta: item.meta && typeof item.meta === 'object' ? item.meta : {}
    };
  }

  function evidencePayloadSize(item = {}) {
    if (item.size) return Number(item.size);
    if (item.dataUrl) return Math.ceil(String(item.dataUrl).length * .75);
    return new Blob([String(item.content || '')]).size;
  }

  function normalizePages(pages) {
    if (!pages || typeof pages !== 'object') return {};
    return Object.fromEntries(Object.entries(pages).map(([key, page]) => [key, normalizePageRecord(page)]));
  }

  function normalizePageRecord(page = {}) {
    const now = new Date().toISOString();
    return {
      url: page.url || location.href,
      canonicalUrl: page.canonicalUrl || page.url || location.href,
      title: page.title || '',
      firstSeenAt: page.firstSeenAt || now,
      lastSeenAt: page.lastSeenAt || page.firstSeenAt || now,
      lastCheckedAt: page.lastCheckedAt || '',
      snapshots: Array.isArray(page.snapshots) ? page.snapshots.slice(-12) : [],
      lastComparison: page.lastComparison || null,
      surveys: Array.isArray(page.surveys) ? page.surveys.slice(-20) : []
    };
  }

  function normalizeExpedition(item) {
    const now = new Date().toISOString();
    return {
      id: item?.id || makeId(),
      name: String(item?.name || 'Untitled expedition'),
      question: String(item?.question || ''),
      notes: String(item?.notes || ''),
      conclusion: String(item?.conclusion || ''),
      status: EXPEDITION_STATUSES.includes(item?.status) ? item.status : 'paused',
      tags: Array.isArray(item?.tags) ? item.tags : [],
      startedAt: item?.startedAt || now,
      updatedAt: item?.updatedAt || item?.startedAt || now,
      completedAt: item?.completedAt || ''
    };
  }

  function getExpedition(id) {
    return state.expeditions.find((item) => item.id === id) || null;
  }

  function getActiveExpedition() {
    const active = getExpedition(settings.activeExpeditionId);
    return active && active.status !== 'complete' ? active : null;
  }

  function expeditionSpecimens(id) {
    return state.specimens.filter((item) => item.expeditionId === id).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  }

  function recordTrailVisit() {
    if (!state.trailEntries) state.trailEntries = [];
    const now = new Date().toISOString();
    const url = location.href;
    const key = normalizeUrl(url);
    const last = state.trailEntries.at(-1);
    if (last && normalizeUrl(last.url) === key && Date.now() - new Date(last.visitedAt).getTime() < 60000) {
      last.title = document.title || last.title;
      last.visitedAt = now;
    } else {
      state.trailEntries.push({
        id: makeId(),
        url,
        canonicalUrl: getCanonicalUrl(),
        title: document.title || location.hostname,
        referrer: document.referrer || (last && safeHostname(last.url) === location.hostname && Date.now() - new Date(last.visitedAt).getTime() < 10 * 60 * 1000 ? last.url : ''),
        visitedAt: now
      });
      state.trailEntries = state.trailEntries.slice(-500);
    }
    persistState();
  }

  function captureDiscoveryContext() {
    const currentEntry = [...(state.trailEntries || [])].reverse().find((entry) => normalizeUrl(entry.url) === normalizeUrl(location.href));
    const referrer = document.referrer || currentEntry?.referrer || '';
    const parent = referrer ? [...state.specimens].sort(sortNewest).find((item) => normalizeUrl(item.url) === normalizeUrl(referrer)) : null;
    return {
      discoveryPath: referrer,
      discoveryTrailEntryId: currentEntry?.id || '',
      parentSpecimenId: parent?.id || ''
    };
  }
  function pageKey(url = location.href) {
    return normalizeUrl(url);
  }

  function getPageRecord(url = location.href) {
    return state.pages?.[pageKey(url)] || null;
  }

  function ensurePageRecord(url = location.href) {
    const key = pageKey(url);
    if (!state.pages || typeof state.pages !== 'object') state.pages = {};
    if (!state.pages[key]) {
      const now = new Date().toISOString();
      state.pages[key] = {
        url,
        canonicalUrl: getCanonicalUrl(),
        title: document.title,
        firstSeenAt: now,
        lastSeenAt: now,
        lastCheckedAt: '',
        snapshots: [],
        lastComparison: null,
        surveys: []
      };
    }
    return state.pages[key];
  }

  function capturePageSnapshot() {
    const source = document.querySelector('main, article, [role="main"]') || document.body || document.documentElement;
    const rawText = source?.innerText || source?.textContent || '';
    const textValue = rawText.replace(/\s+/g, ' ').trim().slice(0, 180000);
    const words = textValue ? textValue.split(/\s+/).filter(Boolean) : [];
    const description = document.querySelector('meta[name="description"]')?.content || '';
    return {
      capturedAt: new Date().toISOString(),
      title: document.title || '',
      description: description.trim().slice(0, 500),
      wordCount: words.length,
      linkCount: document.links?.length || 0,
      imageCount: document.images?.length || 0,
      headingCount: document.querySelectorAll('h1,h2,h3,h4,h5,h6').length,
      textHash: fnv1a(textValue),
      tokenSignature: tokenSignature(words),
      excerpt: textValue.slice(0, 700)
    };
  }

  function tokenSignature(words) {
    const unique = new Set();
    for (const word of words) {
      const clean = word.toLowerCase().replace(/[^a-z0-9]+/g, '');
      if (clean.length < 4) continue;
      unique.add(fnv1a(clean));
      if (unique.size >= 1200) break;
    }
    return [...unique].sort().slice(0, 256);
  }

  function compareSnapshots(previous, current) {
    if (!previous || !current) return { status: 'unchecked', similarity: null, changes: [] };
    const previousTokens = new Set(previous.tokenSignature || []);
    const currentTokens = new Set(current.tokenSignature || []);
    let intersection = 0;
    for (const token of previousTokens) if (currentTokens.has(token)) intersection += 1;
    const union = new Set([...previousTokens, ...currentTokens]).size;
    const similarity = union ? intersection / union : (previous.textHash === current.textHash ? 1 : 0);
    const changes = [];
    if (previous.title !== current.title) changes.push(`Title changed from “${truncate(previous.title, 55)}” to “${truncate(current.title, 55)}”.`);
    const wordDelta = current.wordCount - previous.wordCount;
    if (Math.abs(wordDelta) >= Math.max(25, previous.wordCount * 0.08)) changes.push(`Visible text changed by ${wordDelta > 0 ? '+' : ''}${wordDelta.toLocaleString()} words.`);
    const linkDelta = current.linkCount - previous.linkCount;
    if (Math.abs(linkDelta) >= 5) changes.push(`Link count changed by ${linkDelta > 0 ? '+' : ''}${linkDelta}.`);
    const imageDelta = current.imageCount - previous.imageCount;
    if (Math.abs(imageDelta) >= 3) changes.push(`Image count changed by ${imageDelta > 0 ? '+' : ''}${imageDelta}.`);
    if (similarity < 0.88) changes.push(`Text similarity is ${Math.round(similarity * 100)}%.`);
    const changed = previous.textHash !== current.textHash && (changes.length > 0 || similarity < 0.96);
    return {
      status: changed ? 'changed' : 'unchanged',
      similarity,
      changes,
      comparedAt: current.capturedAt,
      previousCapturedAt: previous.capturedAt
    };
  }

  function currentPageComparison() {
    const record = getPageRecord();
    const previous = record?.snapshots?.at(-1);
    if (!previous) return { status: 'unchecked', similarity: null, changes: [] };
    return compareSnapshots(previous, capturePageSnapshot());
  }

  function recordPageCheckpoint(force = false) {
    const record = ensurePageRecord();
    const current = capturePageSnapshot();
    const previous = record.snapshots.at(-1) || null;
    const comparison = compareSnapshots(previous, current);
    record.title = current.title;
    record.lastSeenAt = current.capturedAt;
    record.lastCheckedAt = current.capturedAt;
    record.lastComparison = comparison;
    if (!previous || force || comparison.status === 'changed') {
      record.snapshots.push(current);
      if (record.snapshots.length > 12) record.snapshots.splice(0, record.snapshots.length - 12);
    }
    persistState();
    return { record, comparison, baselineCreated: !previous };
  }

  function fnv1a(value) {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  }

  function getCanonicalUrl() {
    return document.querySelector('link[rel="canonical"]')?.href || location.href;
  }

  function normalizeUrl(url) {
    try {
      const parsed = new URL(url);
      parsed.hash = '';
      return parsed.href.replace(/\/$/, '');
    } catch {
      return url;
    }
  }

  function currentPageSpecimens() {
    const url = normalizeUrl(location.href);
    return state.specimens.filter((item) => normalizeUrl(item.url) === url);
  }

  function injectPageStyles() {
    const css = `
      .${HIGHLIGHT_CLASS} {
        background: rgba(255, 172, 36, 0.38) !important;
        color: inherit !important;
        box-shadow: inset 0 -2px 0 rgba(196, 105, 0, 0.9) !important;
        border-radius: 2px !important;
        cursor: pointer !important;
      }
      .${ELEMENT_CLASS} {
        outline: 3px solid rgba(255, 145, 26, 0.95) !important;
        outline-offset: 3px !important;
        cursor: crosshair !important;
      }
      html.ifg-hide-page-marks .${HIGHLIGHT_CLASS} {
        background: transparent !important;
        box-shadow: none !important;
      }
      html.ifg-hide-page-marks .${ELEMENT_CLASS} {
        outline: none !important;
      }
      html.ifg-mark-element-mode, html.ifg-mark-element-mode * {
        cursor: crosshair !important;
      }
      html.ifg-mark-element-mode #${UI_ID}, html.ifg-mark-element-mode #${UI_ID} * {
        cursor: default !important;
      }
    `;
    if (typeof GM_addStyle === 'function') {
      GM_addStyle(css);
    } else {
      const style = document.createElement('style');
      style.textContent = css;
      document.head.appendChild(style);
    }
    applyMarksVisibility();
  }

  function render() {
    const current = currentPageSpecimens();
    const allCount = state.specimens.length;
    const activeExpedition = getActiveExpedition();
    const themeClass = settings.theme === 'dark' ? 'theme-dark' : settings.theme === 'light' ? 'theme-light' : 'theme-system';
    const comparison = currentPageComparison();
    const changeClass = comparison.status === 'changed' ? 'page-changed' : comparison.status === 'unchanged' ? 'page-unchanged' : '';

    root.innerHTML = `
      <style>${uiCss()}</style>
      <div class="ifg-shell ${themeClass} ${settings.drawerOpen ? 'is-open' : ''} ${settings.cabinetMode ? 'cabinet-mode' : ''} workspace-${settings.workspaceMode === 'advanced' ? 'advanced' : 'easy'} ${settings.reducedMotion ? 'reduce-motion' : ''}" data-theme="${escapeHtml(settings.theme)}" style="--ifg-text-scale:${Number(settings.textScale || 1)}">
        <button class="ifg-tab" id="ifg-toggle" type="button" aria-label="Open Internet Field Guide" aria-expanded="${settings.drawerOpen ? 'true' : 'false'}" aria-controls="ifg-drawer">
          <span class="ifg-tab-dot ${current.length ? 'has-specimens' : ''} ${changeClass}"></span>
          <span class="ifg-tab-label">FIELD GUIDE</span>
        </button>

        <aside class="ifg-drawer" id="ifg-drawer" role="dialog" aria-label="Internet Field Guide" aria-hidden="${settings.drawerOpen ? 'false' : 'true'}">
          <header class="ifg-header">
            <div>
              <div class="ifg-kicker">OBSERVE THE WEB IN THE WILD</div>
              <h1>${APP_NAME}</h1>
            </div>
            <div class="ifg-header-actions">
              <button class="ifg-mode-chip" id="ifg-mode-toggle" type="button" title="Switch workspace mode">${settings.workspaceMode === 'advanced' ? 'ADVANCED' : 'EASY'}</button>
              <button class="ifg-icon-button" id="ifg-command-open" type="button" aria-label="Open command palette" title="Command palette · Alt Shift P">⌘</button>
              <button class="ifg-icon-button" id="ifg-expand" type="button" aria-label="${settings.cabinetMode ? 'Exit full cabinet' : 'Open full cabinet'}" title="${settings.cabinetMode ? 'Exit full cabinet' : 'Full cabinet'}">${settings.cabinetMode ? '↘' : '↖'}</button>
              <button class="ifg-icon-button" id="ifg-close" type="button" aria-label="Close">×</button>
            </div>
          </header>

          <div class="ifg-active-expedition-slot">${activeExpedition ? `<button class="ifg-active-expedition" type="button" data-tab="expeditions"><span>ACTIVE EXPEDITION</span><strong>${escapeHtml(activeExpedition.name)}</strong><small>${escapeHtml(truncate(activeExpedition.question, 90) || 'Open the expedition notebook')}</small></button>` : ''}</div>

          <div class="ifg-page-strip">
            <div class="ifg-page-icon">${escapeHtml((location.hostname || '?').slice(0, 1).toUpperCase())}</div>
            <div class="ifg-page-copy">
              <strong title="${escapeHtml(document.title)}">${escapeHtml(document.title || location.hostname)}</strong>
              <span title="${escapeHtml(location.href)}">${escapeHtml(location.hostname)}</span>
            </div>
            <div class="ifg-page-status ${changeClass}" title="Page revisit status">${comparison.status === 'changed' ? 'CHANGED' : comparison.status === 'unchanged' ? 'STABLE' : `${current.length}`}</div>
          </div>

          <nav class="ifg-nav" aria-label="Field Guide sections">
            ${navButton('observe', 'Observe')}
            ${navButton('page', `This page ${current.length ? `<span>${current.length}</span>` : ''}`)}
            ${navButton('archive', `Archive <span>${allCount}</span>`)}
            ${navButton('lens', `Habitat Lens ${settings.lensActive ? '<span>ON</span>' : ''}`, 'ifg-advanced-nav')}
            ${navButton('expeditions', `Expeditions <span>${state.expeditions.length}</span>`, 'ifg-advanced-nav')}
            ${navButton('insights', 'Collection', 'ifg-advanced-nav')}
            ${navButton('settings', settings.workspaceMode === 'advanced' ? 'Settings' : 'More')}
          </nav>

          <main class="ifg-main">
            ${settings.tab === 'observe' ? observeView() : ''}
            ${settings.tab === 'page' ? pageView(current) : ''}
            ${settings.tab === 'lens' ? lensView() : ''}
            ${settings.tab === 'expeditions' ? expeditionsView() : ''}
            ${settings.tab === 'archive' ? archiveView() : ''}
            ${settings.tab === 'insights' ? collectionView() : ''}
            ${settings.tab === 'settings' ? settingsView() : ''}
          </main>

          <footer class="ifg-footer">
            <span id="ifg-save-status" role="status" aria-live="polite"><i></i> Local only</span>
            <span>v${VERSION}</span>
          </footer>
        </aside>
        ${undoSnapshot ? undoBar() : ''}
        ${commandPaletteOpen ? commandPalette() : ''}
        ${!settings.onboardingComplete && !state.specimens.length && !state.expeditions.length ? onboardingPanel() : ''}
        <div class="ifg-toast" id="ifg-toast" role="status"></div>
      </div>
    `;

    host.style.pointerEvents = settings.drawerOpen ? 'auto' : 'none';
    const toggle = root.getElementById('ifg-toggle');
    if (toggle) toggle.style.pointerEvents = 'auto';

    bindUiEvents();
  }
  function navButton(tab, label, extraClass = '') {
    return `<button type="button" class="ifg-nav-button ${extraClass} ${settings.tab === tab ? 'active' : ''}" data-tab="${tab}">${label}</button>`;
  }

  function observeView() {
    const sensitive = detectSensitivePage();
    const active = getActiveExpedition();
    return `
      <section class="ifg-section">
        <div class="ifg-section-heading">
          <div>
            <div class="ifg-eyebrow">${settings.workspaceMode === 'advanced' ? 'QUICK CAPTURE' : 'EASY CAPTURE'}</div>
            <h2>${settings.workspaceMode === 'advanced' ? 'What did you encounter?' : 'Mark it. Describe it. Save it.'}</h2>
          </div>
        </div>

        ${active ? `<div class="ifg-expedition-capture"><span>Collected into</span><strong>${escapeHtml(active.name)}</strong><button type="button" data-tab="expeditions">Change</button></div>` : `<button type="button" class="ifg-expedition-invite" data-tab="expeditions"><span>◇</span><div><strong>Start an expedition</strong><small>Group observations around a question and preserve the trail between them.</small></div></button>`}

        ${sensitive.length && settings.sensitiveWarnings ? `<div class="ifg-sensitive"><strong>Capture caution</strong><p>${escapeHtml(sensitive.join(' '))} Review the page before preserving private material.</p></div>` : ''}

        <div class="ifg-action-grid">
          ${actionButton('page-note', '✎', 'Field note', 'Record the page as a whole')}
          ${actionButton('highlight', '▰', 'Highlight', 'Capture selected text')}
          ${actionButton('mark-element', '⌖', 'Mark element', 'Attach a note to an interface')}
          ${actionButton('capture-page', '▣', 'Capture page', 'Record metadata and a page fingerprint')}
          ${actionButton('habitat-lens', '⌁', 'Habitat Lens', 'Reveal page structure and behavior')}
        </div>

        <button type="button" class="ifg-wide-toggle" id="ifg-toggle-marks">
          <span>${settings.marksVisible ? '◉' : '○'} Page marks</span>
          <strong>${settings.marksVisible ? 'VISIBLE' : 'HIDDEN'}</strong>
        </button>

        ${draftEditor()}
      </section>
    `;
  }
  function actionButton(action, icon, title, description) {
    const active = (action === 'mark-element' && markElementMode) || (action === 'habitat-lens' && settings.lensActive) ? 'active' : '';
    return `
      <button type="button" class="ifg-action-card ${active}" data-action="${action}">
        <span class="ifg-action-icon">${icon}</span>
        <strong>${title}</strong>
        <small>${description}</small>
      </button>
    `;
  }

  function draftEditor() {
    const draft = activeDraft;
    const hasDraft = Boolean(draft.title || draft.observation || draft.selectedText || draft.selector || selectedSpecimenId);
    if (!hasDraft) {
      return `
        <div class="ifg-empty-note">
          <div class="ifg-empty-symbol">◎</div>
          <strong>No active observation</strong>
          <p>Choose a capture method above. Observation and interpretation remain separate.</p>
        </div>
      `;
    }

    const expeditionOptions = [`<option value="">No expedition</option>`, ...state.expeditions.map((item) => `<option value="${escapeAttr(item.id)}" ${item.id === draft.expeditionId ? 'selected' : ''}>${escapeHtml(item.name)}${item.status === 'complete' ? ' · complete' : ''}</option>`)].join('');
    const relatedOptions = state.specimens
      .filter((item) => item.id !== selectedSpecimenId)
      .sort(sortNewest)
      .slice(0, 250)
      .map((item) => `<option value="${escapeAttr(item.id)}">${escapeHtml(truncate(item.title || 'Untitled specimen', 72))}</option>`).join('');
    const outgoingLinks = (draft.relationships || []).map((link) => ({ ...link, item: state.specimens.find((item) => item.id === link.targetId) })).filter((link) => link.item);
    const incomingLinks = selectedSpecimenId ? state.specimens.flatMap((item) => (item.relationships || []).filter((link) => link.targetId === selectedSpecimenId).map((link) => ({ ...link, item }))) : [];

    return `
      <form id="ifg-specimen-form" class="ifg-editor">
        <div class="ifg-editor-banner">
          <span>${annotationLabel(draft.annotationType)}</span>
          ${draft.selectedText ? `<em>“${escapeHtml(truncate(draft.selectedText, 110))}”</em>` : ''}
          ${draft.selector ? `<code>${escapeHtml(truncate(draft.selector, 110))}</code>` : ''}
        </div>

        ${field('title', 'Specimen title', `<input id="ifg-title" name="title" value="${escapeAttr(draft.title)}" placeholder="Name what you encountered" maxlength="160" required>`)}
        ${field('observation', 'What did you observe?', `<textarea id="ifg-observation" name="observation" rows="4" placeholder="Describe only what was present or what happened.">${escapeHtml(draft.observation)}</textarea>`, 'Keep observable facts separate from your interpretation.')}
        ${field('interpretation', 'What do you think it means?', `<textarea id="ifg-interpretation" name="interpretation" rows="3" placeholder="Record your interpretation, not a claim of intent.">${escapeHtml(draft.interpretation)}</textarea>`)}

        <div class="ifg-two-col">
          ${field('fieldMark', 'Field mark', selectHtml('fieldMark', taxonomyOptions('fieldMark'), draft.fieldMark))}
          ${settings.workspaceMode === 'easy' ? field('specimenType', 'Specimen type', selectHtml('specimenType', taxonomyOptions('specimenType'), draft.specimenType)) : field('confidence', 'Confidence', selectHtml('confidence', taxonomyOptions('confidence'), draft.confidence))}
        </div>
        ${settings.workspaceMode === 'advanced' ? `<div class="ifg-two-col">${field('rarity', 'Rarity', selectHtml('rarity', taxonomyOptions('rarity'), draft.rarity))}${field('revisitOn', 'Revisit date', `<input id="ifg-revisitOn" name="revisitOn" type="date" value="${escapeAttr(draft.revisitOn || '')}">`)}</div>` : `<div hidden><select id="ifg-confidence" name="confidence"><option selected>${escapeHtml(draft.confidence || 'Medium')}</option></select><select id="ifg-rarity" name="rarity"><option selected>${escapeHtml(draft.rarity || 'Insufficient evidence')}</option></select><input id="ifg-revisitOn" name="revisitOn" type="date" value="${escapeAttr(draft.revisitOn || '')}"><select id="ifg-habitat" name="habitat"><option selected>${escapeHtml(draft.habitat || 'Unknown habitat')}</option></select><select id="ifg-condition" name="condition"><option selected>${escapeHtml(draft.condition || 'Maintained')}</option></select><select id="ifg-behavior" name="behavior"><option selected>${escapeHtml(draft.behavior || 'Unpredictable')}</option></select><input id="ifg-tags" name="tags" value="${escapeAttr((draft.tags || []).join(', '))}"><textarea id="ifg-alternatives" name="alternatives">${escapeHtml(draft.alternatives || '')}</textarea><textarea id="ifg-questions" name="questions">${escapeHtml(draft.questions || '')}</textarea></div>`}

        ${settings.workspaceMode === 'advanced' ? `<div class="ifg-expedition-field">${field('expeditionId', 'Expedition', `<select id="ifg-expeditionId" name="expeditionId">${expeditionOptions}</select>`, 'The active expedition is selected automatically for new specimens.')}</div>` : `<input type="hidden" name="expeditionId" value="${escapeAttr(draft.expeditionId || '')}">`}

        ${settings.workspaceMode === 'advanced' ? `<details class="ifg-details">
          <summary>Classification, relationships, and follow-up</summary>
          <div class="ifg-details-body">
            <div class="ifg-two-col">
              ${field('habitat', 'Habitat', selectHtml('habitat', taxonomyOptions('habitat'), draft.habitat))}
              ${field('condition', 'Condition', selectHtml('condition', taxonomyOptions('condition'), draft.condition))}
            </div>
            <div class="ifg-two-col">
              ${field('behavior', 'Behavior', selectHtml('behavior', taxonomyOptions('behavior'), draft.behavior))}
              ${field('specimenType', 'Specimen type', selectHtml('specimenType', taxonomyOptions('specimenType'), draft.specimenType))}
            </div>
            ${field('tags', 'Tags', `<input id="ifg-tags" name="tags" value="${escapeAttr((draft.tags || []).join(', '))}" placeholder="old web, dark pattern, handmade">`)}
            ${field('alternatives', 'Alternative explanations', `<textarea id="ifg-alternatives" name="alternatives" rows="2" placeholder="What else could explain this?">${escapeHtml(draft.alternatives || '')}</textarea>`)}
            ${field('questions', 'Questions raised', `<textarea id="ifg-questions" name="questions" rows="2" placeholder="What would you need to learn next?">${escapeHtml(draft.questions || '')}</textarea>`)}
            ${relatedOptions ? `<div class="ifg-relationship-builder"><strong>Link another specimen</strong><div class="ifg-two-col"><label class="ifg-field"><span>Relationship</span><select id="ifg-relationshipType" name="relationshipType">${RELATIONSHIP_TYPES.map((value) => `<option>${escapeHtml(value)}</option>`).join('')}</select></label><label class="ifg-field"><span>Related specimen</span><select id="ifg-relatedSpecimenId" name="relatedSpecimenId"><option value="">Choose a specimen…</option>${relatedOptions}</select></label></div>${outgoingLinks.length || incomingLinks.length ? `<div class="ifg-existing-links">${outgoingLinks.slice(0, 6).map((link) => `<button type="button" data-remove-relationship="${escapeAttr(link.id)}" title="Remove relationship">${escapeHtml(link.type)} · ${escapeHtml(truncate(link.item.title, 38))}<b>×</b></button>`).join('')}${incomingLinks.slice(0, 4).map((link) => `<span title="Relationship recorded on the other specimen">↤ ${escapeHtml(link.type)} · ${escapeHtml(truncate(link.item.title, 38))}</span>`).join('')}</div>` : ''}</div>` : ''}
          </div>
        </details>` : ''}

        ${selectedSpecimenId && ['highlight','element'].includes(draft.annotationType) ? annotationRepairPanel(draft) : ''}

        ${settings.workspaceMode === 'easy' ? '<details class="ifg-easy-evidence"><summary>Add evidence or archive reference</summary>' : ''}
        <div class="ifg-evidence-block">
          <div class="ifg-evidence-heading"><strong>Evidence cabinet</strong><span>${(draft.evidence || []).length} record${(draft.evidence || []).length === 1 ? '' : 's'} · ${formatBytes((draft.evidence || []).reduce((sum, item) => sum + evidencePayloadSize(item), 0))}</span></div>
          <div class="ifg-evidence-actions">
            <label class="ifg-evidence-add">+ Attach image<input id="ifg-evidence-file" type="file" accept="image/png,image/jpeg,image/webp" multiple hidden></label>
            <button type="button" data-evidence-action="viewport">Capture viewport</button>
            <button type="button" data-evidence-action="element" ${draft.selector ? '' : 'disabled'}>Capture element</button>
            <button type="button" data-evidence-action="html">HTML fragment</button>
            <button type="button" data-evidence-action="text">Readable text</button>
            <button type="button" data-evidence-action="metadata">Page metadata</button>
            <button type="button" data-evidence-action="resources">Resource manifest</button>
          </div>
          <p class="ifg-evidence-help">Viewport and element images are best-effort local renderings. Cross-origin media may be omitted. Every new evidence record receives a SHA-256 integrity hash when supported.</p>
          ${(draft.evidence || []).length ? `<div class="ifg-evidence-list">${draft.evidence.map(evidenceCard).join('')}</div>` : '<div class="ifg-evidence-empty">No preserved evidence yet. Notes and URLs remain distinct from captured source material.</div>'}
          <div class="ifg-archive-reference">
            ${field('externalArchiveUrl', 'External archive reference', `<input id="ifg-externalArchiveUrl" name="externalArchiveUrl" value="${escapeAttr(draft.externalArchiveUrl || '')}" placeholder="Paste an Internet Archive or other preservation URL">`, 'The guide records this reference but never uploads a page automatically.')}
            <div class="ifg-card-actions"><button type="button" data-evidence-action="wayback">Open archive lookup</button>${(draft.evidence || []).length ? '<button type="button" data-evidence-action="export-draft">Export evidence index</button>' : ''}</div>
          </div>
        </div>
        ${settings.workspaceMode === 'easy' ? '</details>' : ''}

        <div class="ifg-editor-actions">
          <button type="button" class="ifg-button ghost" id="ifg-cancel-draft">Cancel</button>
          <button type="submit" class="ifg-button primary">${selectedSpecimenId ? 'Update specimen' : 'Save specimen'}</button>
        </div>
      </form>
    `;
  }
  function lensView() {
    const survey = buildHabitatSurvey();
    const selected = lensFindings.find((item) => item.id === selectedLensFindingId) || null;
    const layerChecks = Object.entries(LENS_LAYER_DEFS).map(([key, def]) => `<label class="ifg-lens-layer-toggle"><input type="checkbox" data-lens-layer="${key}" ${settings.lensLayers[key] ? 'checked' : ''}><span style="--lens-color:${def.color}"></span><b>${escapeHtml(def.label)}</b><small>${escapeHtml(lensLayerDescription(key))}</small></label>`).join('');
    return `
      <section class="ifg-section ifg-lens-section">
        <div class="ifg-section-heading"><div><div class="ifg-eyebrow">HABITAT LENS</div><h2>${settings.lensActive ? `${lensFindings.length} findings visible` : 'Inspect before interpreting'}</h2></div><button type="button" class="ifg-small-button ${settings.lensActive ? 'danger' : ''}" id="ifg-lens-toggle">${settings.lensActive ? 'Disable lens' : 'Activate lens'}</button></div>
        <div class="ifg-lens-intro"><span>⌁</span><div><strong>Descriptive inspection</strong><p>The lens reports visible structure, dimensions, roles, destinations, and accessibility signals. It does not infer motive.</p></div></div>
        <div class="ifg-lens-controls">
          <div class="ifg-segmented"><button type="button" data-lens-mode="easy" class="${settings.lensMode === 'easy' ? 'active' : ''}">Easy</button><button type="button" data-lens-mode="advanced" class="${settings.lensMode === 'advanced' ? 'active' : ''}">Advanced</button></div>
          <div class="ifg-lens-layer-grid ${settings.lensMode === 'easy' ? 'easy' : ''}">${layerChecks}</div>
          <label class="ifg-switch-row"><span><b>Finding labels</b><small>Show compact labels beside highlighted regions.</small></span><input type="checkbox" id="ifg-lens-labels" ${settings.lensLabels ? 'checked' : ''}></label>
          <label class="ifg-range-row"><span>Overlay opacity</span><input id="ifg-lens-opacity" type="range" min="0.35" max="1" step="0.05" value="${Number(settings.lensOpacity || .82)}"><b>${Math.round(Number(settings.lensOpacity || .82) * 100)}%</b></label>
          <button type="button" class="ifg-button" id="ifg-lens-rescan">Rescan page</button>
        </div>
        <div class="ifg-survey-card">
          <div class="ifg-survey-head"><div><span>PAGE SURVEY</span><strong>${survey.interactiveCount} controls · ${survey.overlayCount} overlays · ${survey.externalDomains.length} external domains</strong></div><small>${formatDateTime(survey.capturedAt)}</small></div>
          <div class="ifg-survey-metrics"><span><b>${survey.viewportObstructionPercent}%</b> obstructed</span><span><b>${survey.missingAltCount}</b> missing alt</span><span><b>${survey.unlabelledControlCount}</b> unlabeled</span><span><b>${survey.brokenCount}</b> broken</span></div>
          <div class="ifg-card-actions"><button type="button" id="ifg-save-survey">Save survey</button><button type="button" id="ifg-capture-survey">Capture as specimen</button></div>
        </div>
        ${selected ? lensFindingInspector(selected) : `<div class="ifg-empty-note"><div class="ifg-empty-symbol">⌖</div><strong>Select a highlighted finding</strong><p>Click a lens box on the page to inspect its role, dimensions, accessible name, destination, and observable issues.</p></div>`}
        ${settings.lensActive && lensFindings.length ? `<div class="ifg-lens-finding-list">${lensFindings.slice(0, 80).map((item) => `<button type="button" data-lens-finding="${escapeAttr(item.id)}"><span style="--lens-color:${LENS_LAYER_DEFS[item.layer]?.color || '#e77c1b'}"></span><div><b>${escapeHtml(item.label)}</b><small>${escapeHtml(truncate(item.observation, 105))}</small></div></button>`).join('')}</div>` : ''}
      </section>`;
  }

  function lensFindingInspector(item) {
    return `<article class="ifg-lens-inspector"><div class="ifg-card-topline"><span>${escapeHtml(LENS_LAYER_DEFS[item.layer]?.label || item.layer)}</span><span>${escapeHtml(item.subtype || '')}</span></div><h3>${escapeHtml(item.label)}</h3><p>${escapeHtml(item.observation)}</p><dl><div><dt>Element</dt><dd>${escapeHtml(item.tag || 'unknown')}</dd></div><div><dt>Role</dt><dd>${escapeHtml(item.role || 'none')}</dd></div><div><dt>Accessible name</dt><dd>${escapeHtml(item.accessibleName || 'none detected')}</dd></div><div><dt>Size</dt><dd>${Math.round(item.rect.width)} × ${Math.round(item.rect.height)} px</dd></div>${item.href ? `<div><dt>Destination</dt><dd title="${escapeAttr(item.href)}">${escapeHtml(truncate(item.href, 68))}</dd></div>` : ''}</dl><code>${escapeHtml(item.selector)}</code><div class="ifg-card-actions"><button type="button" data-lens-action="locate" data-id="${escapeAttr(item.id)}">Locate</button><button type="button" data-lens-action="capture" data-id="${escapeAttr(item.id)}">Capture specimen</button></div></article>`;
  }

  function annotationRepairPanel(draft) {
    const status = draft.annotationStatus || {};
    const label = status.status === 'restored' ? `Restored · ${Math.round((status.confidence || 0) * 100)}% confidence` : status.status === 'orphaned' ? 'Original attachment not found' : 'Attachment has not been checked on this page';
    return `<div class="ifg-anchor-panel ${escapeAttr(status.status || 'unchecked')}"><div><span>ANNOTATION ANCHOR</span><strong>${escapeHtml(label)}</strong><small>${status.method ? `Method: ${escapeHtml(status.method)}` : 'Durable anchors combine selectors, text context, roles, names, and nearby content.'}</small></div><div class="ifg-card-actions">${draft.annotationType === 'highlight' ? '<button type="button" data-annotation-repair="highlight">Reattach to selected text</button>' : '<button type="button" data-annotation-repair="element">Pick replacement element</button>'}</div></div>`;
  }

  function evidenceCard(item) {
    const image = item.dataUrl && /^image\//.test(item.mime || '');
    const icon = ({ 'html-fragment': '</>', 'readable-text': '¶', 'page-metadata': 'ⓘ', 'resource-manifest': '⇄', 'viewport-image': '▣', 'element-image': '⌖', image: '▧' })[item.kind] || '□';
    return `<article class="ifg-evidence-record"><div class="ifg-evidence-preview">${image ? `<img src="${escapeAttr(item.dataUrl)}" alt="${escapeAttr(item.name || 'Evidence image')}">` : `<span>${escapeHtml(icon)}</span>`}</div><div class="ifg-evidence-copy"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(evidenceKindLabel(item.kind))} · ${formatBytes(evidencePayloadSize(item))} · ${escapeHtml(formatDateTime(item.createdAt))}</small><code title="${escapeAttr(item.hash || '')}">${item.hash ? `SHA-256 ${escapeHtml(item.hash.slice(0, 18))}…` : 'Hash unavailable'}</code><em>${escapeHtml(item.captureMethod || '')}</em></div><div class="ifg-evidence-record-actions"><button type="button" data-preview-evidence="${escapeAttr(item.id)}" aria-label="Preview evidence">Open</button><button type="button" data-remove-evidence="${escapeAttr(item.id)}" aria-label="Remove evidence">×</button></div></article>`;
  }

  function evidenceKindLabel(kind) {
    return ({ image: 'Attached image', 'viewport-image': 'Viewport rendering', 'element-image': 'Element rendering', 'html-fragment': 'HTML fragment', 'readable-text': 'Readable page text', 'page-metadata': 'Page metadata', 'resource-manifest': 'Resource manifest' })[kind] || capitalize(String(kind || 'evidence').replace(/-/g, ' '));
  }

  function pageView(items) {
    const record = getPageRecord();
    const comparison = currentPageComparison();
    const revisit = revisitPanel(record, comparison);
    if (!items.length) {
      return `
        <section class="ifg-section">
          <div class="ifg-section-heading"><div><div class="ifg-eyebrow">CURRENT HABITAT</div><h2>No specimens yet</h2></div></div>
          ${revisit}
          <div class="ifg-empty-note"><div class="ifg-empty-symbol">○</div><strong>This page is unobserved</strong><p>Create a field note, highlight text, or mark an interface element.</p><button class="ifg-button primary" data-tab="observe">Begin observation</button></div>
        </section>
      `;
    }

    return `
      <section class="ifg-section">
        <div class="ifg-section-heading">
          <div><div class="ifg-eyebrow">CURRENT HABITAT</div><h2>${items.length} specimen${items.length === 1 ? '' : 's'}</h2></div>
          <button class="ifg-small-button" id="ifg-new-page-note">+ New</button>
        </div>
        ${revisit}
        <div class="ifg-card-list">${items.sort(sortNewest).map(specimenCard).join('')}</div>
      </section>
    `;
  }


  function revisitPanel(record, comparison) {
    const snapshots = record?.snapshots || [];
    const status = comparison.status;
    const title = status === 'changed' ? 'This habitat appears to have changed' : status === 'unchanged' ? 'No meaningful change detected' : 'No page baseline yet';
    const details = status === 'changed' && comparison.changes.length
      ? `<ul>${comparison.changes.slice(0, 4).map((change) => `<li>${escapeHtml(change)}</li>`).join('')}</ul>`
      : status === 'unchanged' && comparison.similarity !== null
        ? `<p>Current text similarity: ${Math.round(comparison.similarity * 100)}%. Dynamic pages can still produce noise.</p>`
        : '<p>Create a compact local fingerprint so future visits can be compared without saving the full page.</p>';
    return `
      <div class="ifg-revisit ${status}">
        <div class="ifg-revisit-top"><span>${status === 'changed' ? '△' : status === 'unchanged' ? '✓' : '◌'}</span><div><strong>${title}</strong><small>${snapshots.length} checkpoint${snapshots.length === 1 ? '' : 's'} recorded</small></div></div>
        ${details}
        <button type="button" class="ifg-button" id="ifg-check-page">${snapshots.length ? 'Check and record visit' : 'Create baseline'}</button>
      </div>
    `;
  }

  function expeditionsView() {
    const editing = selectedExpeditionId ? getExpedition(selectedExpeditionId) : null;
    const active = getActiveExpedition();
    const sorted = [...state.expeditions].sort((a, b) => {
      if (a.id === settings.activeExpeditionId) return -1;
      if (b.id === settings.activeExpeditionId) return 1;
      return String(b.updatedAt).localeCompare(String(a.updatedAt));
    });
    return `
      <section class="ifg-section ifg-expeditions-section">
        <div class="ifg-section-heading"><div><div class="ifg-eyebrow">EXPEDITION NOTEBOOKS</div><h2>${active ? escapeHtml(active.name) : 'Follow a question'}</h2></div>${editing ? '<button type="button" class="ifg-small-button" id="ifg-cancel-expedition-edit">Cancel edit</button>' : ''}</div>

        <form id="ifg-expedition-form" class="ifg-expedition-form">
          <div class="ifg-expedition-form-head"><span>${editing ? 'EDIT EXPEDITION' : 'NEW EXPEDITION'}</span><strong>${editing ? escapeHtml(editing.name) : 'Start with a question'}</strong></div>
          ${field('expeditionName', 'Name', `<input id="ifg-expeditionName" name="name" value="${escapeAttr(editing?.name || '')}" placeholder="Websites That Still Feel Handmade" maxlength="120" required>`)}
          ${field('expeditionQuestion', 'Research question', `<textarea id="ifg-expeditionQuestion" name="question" rows="2" placeholder="What are you trying to notice, compare, or understand?">${escapeHtml(editing?.question || '')}</textarea>`)}
          ${field('expeditionNotes', 'Working notes', `<textarea id="ifg-expeditionNotes" name="notes" rows="2" placeholder="Scope, method, cautions, or starting assumptions">${escapeHtml(editing?.notes || '')}</textarea>`)}
          ${field('expeditionTags', 'Tags', `<input id="ifg-expeditionTags" name="tags" value="${escapeAttr((editing?.tags || []).join(', '))}" placeholder="old web, independent sites">`)}
          ${editing ? field('expeditionConclusion', 'Findings so far', `<textarea id="ifg-expeditionConclusion" name="conclusion" rows="3" placeholder="Patterns, contradictions, and provisional conclusions">${escapeHtml(editing?.conclusion || '')}</textarea>`) : ''}
          <div class="ifg-editor-actions"><button type="submit" class="ifg-button primary">${editing ? 'Update expedition' : 'Create and activate'}</button></div>
        </form>

        <div class="ifg-expedition-list">
          ${sorted.length ? sorted.map(expeditionCard).join('') : '<div class="ifg-empty-note"><div class="ifg-empty-symbol">◇</div><strong>No expeditions yet</strong><p>Create one to connect specimens into an investigation and preserve the route between them.</p></div>'}
        </div>
      </section>
    `;
  }

  function expeditionCard(item) {
    const specimens = expeditionSpecimens(item.id);
    const isActive = item.id === settings.activeExpeditionId && item.status !== 'complete';
    const openQuestions = specimens.filter((specimen) => specimen.questions).length;
    const domains = new Set(specimens.map((specimen) => safeHostname(specimen.url))).size;
    const trail = specimens.slice(-6);
    return `<article class="ifg-expedition-card ${isActive ? 'active' : ''}">
      <div class="ifg-expedition-card-top"><span>${isActive ? 'ACTIVE' : escapeHtml(item.status.toUpperCase())}</span><small>${escapeHtml(formatDate(item.startedAt))}</small></div>
      <h3>${escapeHtml(item.name)}</h3>
      ${item.question ? `<p class="ifg-expedition-question">${escapeHtml(item.question)}</p>` : ''}
      <div class="ifg-expedition-metrics"><span><b>${specimens.length}</b> specimens</span><span><b>${domains}</b> domains</span><span><b>${openQuestions}</b> open questions</span></div>
      ${trail.length ? `<div class="ifg-trail"><strong>Discovery trail</strong>${trail.map((specimen, index) => `<button type="button" data-card-action="open" data-id="${escapeAttr(specimen.id)}"><span>${index ? '→' : '○'}</span><div><b>${escapeHtml(truncate(specimen.title, 54))}</b><small>${escapeHtml(safeHostname(specimen.url))}</small></div></button>`).join('')}</div>` : ''}
      ${(item.tags || []).length ? `<div class="ifg-badges">${item.tags.slice(0, 4).map((tag) => `<span>#${escapeHtml(tag)}</span>`).join('')}</div>` : ''}
      <div class="ifg-card-actions ifg-expedition-actions">
        ${item.status !== 'complete' ? `<button type="button" data-expedition-action="${isActive ? 'pause' : 'activate'}" data-id="${escapeAttr(item.id)}">${isActive ? 'Pause' : 'Activate'}</button>` : `<button type="button" data-expedition-action="reopen" data-id="${escapeAttr(item.id)}">Reopen</button>`}
        <button type="button" data-expedition-action="edit" data-id="${escapeAttr(item.id)}">Edit</button>
        <button type="button" data-expedition-action="markdown" data-id="${escapeAttr(item.id)}">Report</button>
        <button type="button" data-expedition-action="html" data-id="${escapeAttr(item.id)}">HTML</button>
        ${item.status !== 'complete' ? `<button type="button" data-expedition-action="complete" data-id="${escapeAttr(item.id)}">Complete</button>` : ''}
        <button type="button" data-expedition-action="delete" data-id="${escapeAttr(item.id)}">Delete</button>
      </div>
    </article>`;
  }

  function archiveView() {
    const sorted = [...state.specimens].sort(sortNewest);
    const dueCount = sorted.filter(isRevisitDue).length;
    const pageSize = Math.max(20, Number(settings.archivePageSize || 50));
    const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
    settings.archivePage = Math.min(Math.max(1, Number(settings.archivePage || 1)), totalPages);
    const visibleItems = sorted.slice((settings.archivePage - 1) * pageSize, settings.archivePage * pageSize);
    return `
      <section class="ifg-section ifg-archive-section">
        <div class="ifg-section-heading">
          <div><div class="ifg-eyebrow">SPECIMEN CABINET</div><h2>${sorted.length} collected${dueCount ? ` · ${dueCount} due` : ''}</h2></div>
          <div class="ifg-heading-actions"><button class="ifg-small-button" id="ifg-cabinet-toggle">${settings.cabinetMode ? 'Drawer view' : 'Full cabinet'}</button><button class="ifg-small-button" id="ifg-export-menu">Export</button></div>
        </div>

        <label class="ifg-search">
          <span>⌕</span>
          <input id="ifg-archive-search" type="search" placeholder="Search notes, expeditions, tags, habitats, domains…">
        </label>

        <div class="ifg-batch-bar">
          <label><input type="checkbox" id="ifg-select-visible"> <span>Select visible</span></label>
          <strong id="ifg-selection-count">${selectedSpecimenIds.size} selected</strong>
          <select id="ifg-batch-action"><option value="">Batch action…</option><option value="tag">Add tag</option><option value="expedition">Assign expedition</option><option value="revisit">Set revisit date</option><option value="archive">Mark archived</option><option value="delete">Delete selected</option></select>
          <button type="button" id="ifg-run-batch">Apply</button>
        </div>

        <div class="ifg-filter-row ifg-filter-row-wide ifg-filter-row-four">
          <select id="ifg-type-filter"><option value="">All specimen types</option>${taxonomyOptions('specimenType').map((value) => `<option>${escapeHtml(value)}</option>`).join('')}</select>
          <select id="ifg-confidence-filter"><option value="">Any confidence</option>${taxonomyOptions('confidence').map((value) => `<option>${escapeHtml(value)}</option>`).join('')}</select>
          <select id="ifg-revisit-filter"><option value="">Any revisit status</option><option value="due">Revisit due</option><option value="scheduled">Revisit scheduled</option><option value="none">No revisit date</option></select>
          <select id="ifg-expedition-filter"><option value="">All expeditions</option><option value="none">No expedition</option>${state.expeditions.map((item) => `<option value="${escapeAttr(item.id)}">${escapeHtml(item.name)}</option>`).join('')}</select>
        </div>

        <div class="ifg-export-panel" id="ifg-export-panel" hidden>
          <button type="button" data-export="json">Export stable JSON archive</button>
          <button type="button" data-export="portable">Export portable archive viewer</button>
          <button type="button" data-export="csv">Export CSV specimen index</button>
          <button type="button" data-export="markdown">Export Markdown notebook</button>
          <button type="button" data-export="html">Export publication HTML</button>
          <button type="button" data-export="evidence">Export evidence index</button>
          <button type="button" id="ifg-import-trigger">Import JSON archive</button>
          <input type="file" id="ifg-import-file" accept="application/json,.json" hidden>
        </div>

        ${totalPages > 1 ? `<div class="ifg-pager"><button type="button" data-archive-page="${settings.archivePage-1}" ${settings.archivePage===1?'disabled':''}>← Previous</button><span>Page ${settings.archivePage} of ${totalPages} · ${pageSize} per page</span><button type="button" data-archive-page="${settings.archivePage+1}" ${settings.archivePage===totalPages?'disabled':''}>Next →</button></div>` : ''}
        <div class="ifg-card-list" id="ifg-archive-list">
          ${visibleItems.length ? visibleItems.map(specimenCard).join('') : '<div class="ifg-empty-note"><div class="ifg-empty-symbol">□</div><strong>The cabinet is empty</strong><p>Your saved observations will appear here.</p></div>'}
        </div>
      </section>
    `;
  }
  function collectionView() {
    const total = state.specimens.length;
    const domains = [...collectionDomainCounts()].sort((a,b) => b[1]-a[1]);
    const tags = [...collectionTagCounts()].sort((a,b) => b[1]-a[1]);
    const types = countBy(state.specimens, 'specimenType');
    const habitats = countBy(state.specimens, 'habitat');
    const orphaned = state.specimens.filter((item) => item.annotationStatus?.status === 'orphaned');
    const unclassified = state.specimens.filter((item) => !item.tags?.length || item.specimenType === 'Unknown organism' || item.habitat === 'Unknown habitat');
    const changedPages = Object.values(state.pages || {}).filter((page) => page.lastComparison?.status === 'changed');
    duplicateGroups = findDuplicateGroups();
    const coverage = total ? Math.round(state.specimens.filter((item) => item.evidence?.length).length / total * 100) : 0;
    return `<section class="ifg-section ifg-collection-section">
      <div class="ifg-section-heading"><div><div class="ifg-eyebrow">COLLECTION INTELLIGENCE</div><h2>Describe the archive, do not score it</h2></div></div>
      <div class="ifg-intelligence-grid">
        ${metricCard(total,'Specimens','Collected observations')}${metricCard(domains.length,'Domains','Distinct habitats')}${metricCard(state.expeditions.length,'Expeditions','Structured investigations')}${metricCard(`${coverage}%`,'Evidence coverage','Specimens with preserved evidence')}${metricCard(orphaned.length,'Orphaned marks','Annotations needing repair')}${metricCard(duplicateGroups.length,'Duplicate groups','Likely records to review')}
      </div>
      <div class="ifg-collection-panels">
        ${collectionPanel('Most observed domains', domains.slice(0,12).map(([name,count]) => [name,count]), 'No domains yet.')}
        ${collectionPanel('Frequent tags', tags.slice(0,12).map(([name,count]) => [`#${name}`,count]), 'No tags yet.')}
        ${collectionPanel('Specimen types', [...types.entries()].sort((a,b)=>b[1]-a[1]).slice(0,12), 'No classifications yet.')}
        ${collectionPanel('Habitats', [...habitats.entries()].sort((a,b)=>b[1]-a[1]).slice(0,12), 'No habitats yet.')}
      </div>
      <div class="ifg-review-queues">
        ${reviewQueue('Needs classification', unclassified, 'unclassified')}
        ${reviewQueue('Orphaned annotations', orphaned, 'orphaned')}
        ${reviewQueue('Recently changed habitats', changedPages.map((page) => ({ id:'',title:page.title || safeHostname(page.url),url:page.url,observation:page.lastComparison?.changes?.join(' ') || 'Page changed.' })), 'changed')}
      </div>
      <div class="ifg-duplicate-panel"><div class="ifg-panel-title"><strong>Duplicate review</strong><span>${duplicateGroups.length} likely group${duplicateGroups.length===1?'':'s'}</span></div>${duplicateGroups.length ? duplicateGroups.slice(0,10).map((group) => `<div class="ifg-duplicate-group"><span>${group.reason}</span>${group.items.map((item)=>`<button type="button" data-card-action="open" data-id="${escapeAttr(item.id)}">${escapeHtml(truncate(item.title,46))}</button>`).join('')}</div>`).join('') : '<p>No likely duplicates detected.</p>'}</div>
    </section>`;
  }

  function metricCard(value,label,description) { return `<div class="ifg-metric-card"><strong>${escapeHtml(String(value))}</strong><b>${escapeHtml(label)}</b><small>${escapeHtml(description)}</small></div>`; }
  function collectionPanel(title, rows, empty) { return `<div class="ifg-collection-panel"><div class="ifg-panel-title"><strong>${escapeHtml(title)}</strong></div>${rows.length ? rows.map(([name,count])=>`<div class="ifg-count-row"><span>${escapeHtml(String(name))}</span><b>${count}</b></div>`).join('') : `<p>${escapeHtml(empty)}</p>`}</div>`; }
  function reviewQueue(title, items, kind) { return `<div class="ifg-review-queue"><div class="ifg-panel-title"><strong>${escapeHtml(title)}</strong><span>${items.length}</span></div>${items.length ? items.slice(0,8).map((item)=>`<button type="button" ${item.id ? `data-card-action="open" data-id="${escapeAttr(item.id)}"` : `data-visit-url="${escapeAttr(item.url)}"`}><b>${escapeHtml(truncate(item.title || safeHostname(item.url),52))}</b><small>${escapeHtml(truncate(item.observation || item.url,90))}</small></button>`).join('') : `<p>Nothing in this queue.</p>`}</div>`; }
  function countBy(items,key) { const map=new Map(); items.forEach((item)=>{const value=String(item?.[key]||'Unclassified'); map.set(value,(map.get(value)||0)+1);}); return map; }
  function collectionDomainCounts() { const map=new Map(); state.specimens.forEach((item)=>{const domain=safeHostname(item.url)||'Unknown'; map.set(domain,(map.get(domain)||0)+1);}); return map; }
  function collectionTagCounts() { const map=new Map(); state.specimens.forEach((item)=>(item.tags||[]).forEach((tag)=>map.set(tag,(map.get(tag)||0)+1))); return map; }
  function findDuplicateGroups() {
    const groups=[]; const byUrl=new Map(); const byTitle=new Map();
    state.specimens.forEach((item)=>{ const url=normalizeUrl(item.url); if(url){if(!byUrl.has(url))byUrl.set(url,[]);byUrl.get(url).push(item);} const title=normalizeAnchorText(item.title||''); if(title.length>7){if(!byTitle.has(title))byTitle.set(title,[]);byTitle.get(title).push(item);} });
    byUrl.forEach((items)=>{if(items.length>1)groups.push({reason:'Same normalized URL',items});});
    byTitle.forEach((items)=>{if(items.length>1 && !groups.some((group)=>group.items[0]?.id===items[0]?.id))groups.push({reason:'Same normalized title',items});});
    return groups;
  }

  function settingsView() {
    const bytes = new Blob([JSON.stringify(state)]).size;
    const checkpoints = Object.values(state.pages || {}).reduce((sum, page) => sum + (page.snapshots?.length || 0), 0);
    const evidenceRecords = state.specimens.reduce((sum, item) => sum + (item.evidence?.length || 0), 0);
    const evidenceBytes = state.specimens.reduce((sum, item) => sum + (item.evidence || []).reduce((subtotal, evidence) => subtotal + evidencePayloadSize(evidence), 0), 0);
    return `
      <section class="ifg-section">
        <div class="ifg-section-heading"><div><div class="ifg-eyebrow">INSTRUMENT SETTINGS</div><h2>Local by design</h2></div></div>

        <div class="ifg-setting-block">
          <strong>Appearance</strong>
          <div class="ifg-segmented">
            ${['system', 'light', 'dark'].map((theme) => `<button type="button" data-theme-choice="${theme}" class="${settings.theme === theme ? 'active' : ''}">${capitalize(theme)}</button>`).join('')}
          </div>
        </div>

        <div class="ifg-setting-block">
          <strong>Interface mode</strong>
          <div class="ifg-segmented"><button type="button" data-workspace-mode="easy" class="${settings.workspaceMode === 'easy' ? 'active' : ''}">Easy</button><button type="button" data-workspace-mode="advanced" class="${settings.workspaceMode === 'advanced' ? 'active' : ''}">Advanced</button></div>
          <p class="ifg-setting-note">Easy mode keeps the capture path minimal. Advanced mode exposes expeditions, Habitat Lens, taxonomy, preservation, and collection analysis.</p>
          <label class="ifg-switch-row"><span><b>Reduce motion</b><small>Disable sliding and animated feedback inside the Field Guide.</small></span><input type="checkbox" id="ifg-motion-setting" ${settings.reducedMotion ? 'checked' : ''}></label>
          <label class="ifg-range-row"><span>Interface text size</span><input id="ifg-text-scale" type="range" min="0.9" max="1.35" step="0.05" value="${Number(settings.textScale || 1)}"><b>${Math.round(Number(settings.textScale || 1)*100)}%</b></label>
          <button type="button" class="ifg-button" id="ifg-show-onboarding">Show first-run guide</button>
        </div>

        <div class="ifg-setting-block">
          <strong>Workspace</strong>
          <label class="ifg-switch-row"><span><b>Full cabinet</b><small>Use the entire browser window for archive work.</small></span><input type="checkbox" id="ifg-cabinet-setting" ${settings.cabinetMode ? 'checked' : ''}></label>
          <label class="ifg-switch-row"><span><b>Sensitive-page warnings</b><small>Warn before capturing likely login, account, financial, or health pages.</small></span><input type="checkbox" id="ifg-sensitive-setting" ${settings.sensitiveWarnings ? 'checked' : ''}></label>
        </div>

        <div class="ifg-setting-block">
          <strong>Habitat Lens</strong>
          <label class="ifg-switch-row"><span><b>Restore lens on page load</b><small>Keep the lens active while browsing until you turn it off.</small></span><input type="checkbox" id="ifg-lens-setting" ${settings.lensActive ? 'checked' : ''}></label>
        </div>

        <div class="ifg-setting-block">
          <strong>Custom taxonomy</strong>
          <p class="ifg-setting-note">Add vocabulary that matches your own research practice. Built-in terms remain available.</p>
          <div class="ifg-taxonomy-builder"><select id="ifg-taxonomy-category">${Object.keys(emptyCustomTaxonomy()).map((key)=>`<option value="${key}">${taxonomyLabel(key)}</option>`).join('')}</select><input id="ifg-taxonomy-value" placeholder="New classification term" maxlength="80"><button type="button" id="ifg-add-taxonomy">Add</button></div>
          <div class="ifg-taxonomy-groups">${Object.entries(state.customTaxonomy || emptyCustomTaxonomy()).filter(([,values])=>values.length).map(([key,values])=>`<div><b>${taxonomyLabel(key)}</b>${values.map((value)=>`<button type="button" data-remove-taxonomy="${escapeAttr(key)}" data-value="${escapeAttr(value)}">${escapeHtml(value)} ×</button>`).join('')}</div>`).join('') || '<small>No custom taxonomy terms yet.</small>'}</div>
        </div>

        <div class="ifg-setting-block ifg-release-block">
          <strong>Stable archive identity</strong>
          <dl class="ifg-stats"><div><dt>Release</dt><dd>v${VERSION}</dd></div><div><dt>Schema</dt><dd>${SCHEMA_VERSION}</dd></div><div><dt>Format</dt><dd>${ARCHIVE_FORMAT_VERSION}</dd></div><div><dt>Archive ID</dt><dd title="${escapeAttr(state.archiveMeta?.archiveId || '')}">${escapeHtml(truncate(state.archiveMeta?.archiveId || 'Pending', 24))}</dd></div><div><dt>Created</dt><dd>${formatDateTime(state.archiveMeta?.createdAt)}</dd></div><div><dt>Updated</dt><dd>${formatDateTime(state.archiveMeta?.updatedAt)}</dd></div></dl>
          <p class="ifg-setting-note">The archive ID remains stable across normal upgrades and exports. Clearing the entire archive begins a new archive identity.</p>
        </div>

        <div class="ifg-setting-block">
          <strong>Archive engine</strong>
          <dl class="ifg-stats"><div><dt>Primary storage</dt><dd>${escapeHtml(storageStatus.engine)}</dd></div><div><dt>IndexedDB cache</dt><dd>${storageStatus.cacheReady ? 'Available' : 'Unavailable'}</dd></div><div><dt>Chunked archive</dt><dd>${storageStatus.chunkCount ? `${storageStatus.chunkCount} chunks` : 'Single record'}</dd></div><div><dt>Last write</dt><dd>${storageStatus.lastWriteAt ? formatDateTime(storageStatus.lastWriteAt) : 'This session'}</dd></div></dl>
          ${storageStatus.error ? `<div class="ifg-validation warn"><strong>Storage warning</strong><p>${escapeHtml(storageStatus.error)}</p></div>` : ''}
          <div class="ifg-setting-actions"><button class="ifg-button" type="button" id="ifg-create-restore">Create restore point</button></div>
          <div class="ifg-restore-list">${restorePoints.length ? restorePoints.map((point)=>`<div><span><b>${escapeHtml(point.label)}</b><small>${escapeHtml(formatDateTime(point.createdAt))} · ${point.state?.specimens?.length || 0} specimens</small></span><button type="button" data-restore-point="${escapeAttr(point.id)}">Restore</button><button type="button" data-delete-restore="${escapeAttr(point.id)}">×</button></div>`).join('') : '<small>No restore points yet.</small>'}</div>
        </div>

        <div class="ifg-setting-block">
          <strong>Archive status</strong>
          <dl class="ifg-stats">
            <div><dt>Specimens</dt><dd>${state.specimens.length}</dd></div>
            <div><dt>Expeditions</dt><dd>${state.expeditions.length}</dd></div>
            <div><dt>Trail visits</dt><dd>${state.trailEntries.length}</dd></div>
            <div><dt>Domains</dt><dd>${new Set(state.specimens.map((item) => safeHostname(item.url))).size}</dd></div>
            <div><dt>Checkpoints</dt><dd>${checkpoints}</dd></div>
            <div><dt>Orphaned marks</dt><dd>${state.specimens.filter((item) => item.annotationStatus?.status === 'orphaned').length}</dd></div>
            <div><dt>Evidence records</dt><dd>${evidenceRecords}</dd></div>
            <div><dt>Evidence payload</dt><dd>${formatBytes(evidenceBytes)}</dd></div>
            <div><dt>Total storage</dt><dd>${formatBytes(bytes)}</dd></div>
          </dl>
        </div>

        <div class="ifg-callout">
          <strong>No telemetry. No account. No hidden sync.</strong>
          <p>Your archive, expeditions, trails, page fingerprints, and evidence images stay in Tampermonkey storage until you export or delete them.</p>
        </div>

        ${lastValidationReport ? `<div class="ifg-validation ${lastValidationReport.ok ? 'ok' : 'warn'}"><strong>${lastValidationReport.ok ? 'Archive validation passed' : `${lastValidationReport.issues.length} archive issue${lastValidationReport.issues.length === 1 ? '' : 's'} found`}</strong><p>${escapeHtml(lastValidationReport.summary)}</p>${lastValidationReport.issues?.length ? `<details><summary>Review issue details</summary><ol>${lastValidationReport.issues.slice(0,40).map((issue)=>`<li>${escapeHtml(typeof issue === 'string' ? issue : issue.message)}</li>`).join('')}</ol>${lastValidationReport.issues.length>40?`<small>${lastValidationReport.issues.length-40} additional issues are not shown.</small>`:''}</details>` : ''}</div>` : ''}
        <div class="ifg-setting-actions">
          <button class="ifg-button" type="button" id="ifg-validate-archive">Validate structure</button>
          <button class="ifg-button" type="button" id="ifg-verify-integrity">Verify evidence hashes</button>
          <button class="ifg-button" type="button" id="ifg-repair-archive">Repair archive</button>
          <button class="ifg-button" type="button" data-export="portable">Portable viewer</button>
          <button class="ifg-button" type="button" data-export="csv">CSV index</button>
          <button class="ifg-button" type="button" data-export="evidence">Evidence index</button>
          <button class="ifg-button" type="button" data-export="json">Export backup</button>
          <button class="ifg-button danger" type="button" id="ifg-clear-archive">Clear archive</button>
        </div>
      </section>
    `;
  }
  function specimenCard(item) {
    const hostname = safeHostname(item.url);
    const icon = FIELD_MARK_ICONS[item.fieldMark] || '◉';
    const due = isRevisitDue(item);
    const expedition = getExpedition(item.expeditionId);
    const links = relatedSpecimensFor(item.id);
    const anchorStatus = item.annotationStatus?.status || 'unchecked';
    return `
      <article class="ifg-specimen-card ${due ? 'revisit-due' : ''} ${selectedSpecimenIds.has(item.id) ? 'selected' : ''}" data-card-id="${escapeAttr(item.id)}" data-search="${escapeAttr(searchBlob(item))}" data-revisit="${due ? 'due' : item.revisitOn ? 'scheduled' : 'none'}" data-expedition="${escapeAttr(item.expeditionId || 'none')}" data-archived="${item.archived ? 'yes' : 'no'}">
        <div class="ifg-card-topline">
          <label class="ifg-card-select"><input type="checkbox" data-select-specimen="${escapeAttr(item.id)}" ${selectedSpecimenIds.has(item.id) ? 'checked' : ''} aria-label="Select ${escapeAttr(item.title || 'specimen')}"></label>
          <span class="ifg-specimen-number">${escapeHtml(specimenNumber(item))}</span>
          <span>${escapeHtml(formatDate(item.updatedAt || item.createdAt))}</span>
        </div>
        <div class="ifg-card-title-row"><span class="ifg-field-mark" title="${escapeAttr(item.fieldMark || '')}">${escapeHtml(icon)}</span><h3>${escapeHtml(item.title || 'Untitled specimen')}</h3></div>
        <div class="ifg-card-url" title="${escapeAttr(item.url)}">${escapeHtml(hostname)}</div>
        ${expedition ? `<div class="ifg-card-expedition"><span>◇</span>${escapeHtml(expedition.name)}</div>` : ''}
        ${item.observation ? `<p>${escapeHtml(truncate(item.observation, 180))}</p>` : ''}
        ${item.evidence?.length ? `<div class="ifg-card-evidence">${item.evidence[0].dataUrl ? `<img loading="lazy" src="${escapeAttr(item.evidence[0].dataUrl)}" alt="Evidence thumbnail">` : '<span class="ifg-card-evidence-icon">□</span>'}<span>${item.evidence.length} evidence record${item.evidence.length === 1 ? '' : 's'} · ${formatBytes(item.evidence.reduce((sum, evidence) => sum + evidencePayloadSize(evidence), 0))}</span></div>` : ''}
        <div class="ifg-badges">
          <span>${escapeHtml(item.specimenType || 'Unknown organism')}</span>
          <span>${escapeHtml(item.confidence || 'Medium')} confidence</span>
          ${links.length ? `<span>${links.length} relation${links.length === 1 ? '' : 's'}</span>` : ''}
          ${['highlight','element'].includes(item.annotationType) ? `<span class="anchor-${escapeAttr(anchorStatus)}">${anchorStatus === 'restored' ? `Anchored ${Math.round((item.annotationStatus?.confidence || 0) * 100)}%` : anchorStatus === 'orphaned' ? 'Anchor lost' : 'Anchor unchecked'}</span>` : ''}
          ${due ? '<span class="due">Revisit due</span>' : item.revisitOn ? `<span>Revisit ${escapeHtml(formatDate(item.revisitOn))}</span>` : ''}
          ${(item.tags || []).slice(0, 2).map((tag) => `<span>#${escapeHtml(tag)}</span>`).join('')}
        </div>
        <div class="ifg-card-actions">
          <button type="button" data-card-action="open" data-id="${escapeAttr(item.id)}">Open</button>
          ${normalizeUrl(item.url) === normalizeUrl(location.href) && item.annotationType !== 'page' ? `<button type="button" data-card-action="locate" data-id="${escapeAttr(item.id)}">Locate</button>` : ''}
          <button type="button" data-card-action="visit" data-id="${escapeAttr(item.id)}">Visit</button>
          ${item.evidence?.length ? `<button type="button" data-card-action="evidence" data-id="${escapeAttr(item.id)}">Evidence</button>` : ''}
          <button type="button" data-card-action="delete" data-id="${escapeAttr(item.id)}">Delete</button>
        </div>
      </article>
    `;
  }
  function field(name, label, control, help = '') {
    return `<label class="ifg-field" for="ifg-${name}"><span>${label}</span>${control}${help ? `<small>${help}</small>` : ''}</label>`;
  }

  function selectHtml(name, options, selected) {
    return `<select id="ifg-${name}" name="${name}">${options.map((value) => `<option value="${escapeAttr(value)}" ${value === selected ? 'selected' : ''}>${escapeHtml(value)}</option>`).join('')}</select>`;
  }

  function annotationLabel(type) {
    return ({ page: 'PAGE NOTE', highlight: 'TEXT SPECIMEN', element: 'ELEMENT SPECIMEN', capture: 'PAGE CAPTURE', survey: 'HABITAT SURVEY' })[type] || 'SPECIMEN';
  }

  function bindUiEvents() {
    root.getElementById('ifg-toggle')?.addEventListener('click', () => setDrawer(!settings.drawerOpen));
    root.getElementById('ifg-close')?.addEventListener('click', () => setDrawer(false));
    root.getElementById('ifg-expand')?.addEventListener('click', toggleCabinetMode);
    root.getElementById('ifg-cabinet-toggle')?.addEventListener('click', toggleCabinetMode);
    root.getElementById('ifg-mode-toggle')?.addEventListener('click', toggleWorkspaceMode);
    root.getElementById('ifg-command-open')?.addEventListener('click', () => { commandPaletteOpen=true;render();setTimeout(()=>root.getElementById('ifg-command-search')?.focus(),0); });

    root.querySelectorAll('[data-tab]').forEach((button) => {
      button.addEventListener('click', () => {
        settings.tab = button.dataset.tab;
        if (['lens','expeditions','insights'].includes(settings.tab)) settings.workspaceMode = 'advanced';
        persistSettings();
        render();
      });
    });

    root.querySelectorAll('[data-action]').forEach((button) => {
      button.addEventListener('click', () => handleCaptureAction(button.dataset.action));
    });

    root.getElementById('ifg-toggle-marks')?.addEventListener('click', () => {
      settings.marksVisible = !settings.marksVisible;
      persistSettings();
      applyMarksVisibility();
      render();
    });

    root.getElementById('ifg-lens-toggle')?.addEventListener('click', toggleHabitatLens);
    root.getElementById('ifg-lens-rescan')?.addEventListener('click', () => scanHabitat(true));
    root.getElementById('ifg-save-survey')?.addEventListener('click', saveHabitatSurvey);
    root.getElementById('ifg-capture-survey')?.addEventListener('click', captureHabitatSurvey);
    root.querySelectorAll('[data-lens-layer]').forEach((control) => control.addEventListener('change', () => {
      settings.lensLayers[control.dataset.lensLayer] = control.checked;
      persistSettings();
      if (settings.lensActive) scanHabitat(true); else render();
    }));
    root.querySelectorAll('[data-lens-mode]').forEach((button) => button.addEventListener('click', () => {
      settings.lensMode = button.dataset.lensMode;
      if (settings.lensMode === 'easy') settings.lensLayers = { ...settings.lensLayers, controls: true, overlays: true, accessibility: true, external: true, hidden: false, broken: false };
      persistSettings();
      if (settings.lensActive) scanHabitat(true); else render();
    }));
    root.getElementById('ifg-lens-labels')?.addEventListener('change', (event) => {
      settings.lensLabels = event.currentTarget.checked; persistSettings(); if (settings.lensActive) renderLensOverlays(); render();
    });
    root.getElementById('ifg-lens-opacity')?.addEventListener('input', (event) => {
      settings.lensOpacity = Number(event.currentTarget.value); persistSettings(); if (settings.lensActive) renderLensOverlays();
    });
    root.querySelectorAll('[data-lens-finding]').forEach((button) => button.addEventListener('click', () => selectLensFinding(button.dataset.lensFinding)));
    root.querySelectorAll('[data-lens-action]').forEach((button) => button.addEventListener('click', () => handleLensAction(button.dataset.lensAction, button.dataset.id)));

    root.getElementById('ifg-specimen-form')?.addEventListener('submit', saveDraftFromForm);
    root.getElementById('ifg-cancel-draft')?.addEventListener('click', resetDraft);
    root.getElementById('ifg-new-page-note')?.addEventListener('click', () => startDraft('page'));
    root.getElementById('ifg-check-page')?.addEventListener('click', checkPageNow);
    root.getElementById('ifg-evidence-file')?.addEventListener('change', attachEvidence);
    root.querySelectorAll('[data-evidence-action]').forEach((button) => button.addEventListener('click', () => handleEvidenceAction(button.dataset.evidenceAction)));
    root.querySelectorAll('[data-preview-evidence]').forEach((button) => button.addEventListener('click', () => previewEvidence(button.dataset.previewEvidence)));
    root.querySelectorAll('[data-remove-evidence]').forEach((button) => button.addEventListener('click', () => removeEvidence(button.dataset.removeEvidence)));
    root.querySelectorAll('[data-remove-relationship]').forEach((button) => button.addEventListener('click', () => removeRelationshipFromDraft(button.dataset.removeRelationship)));
    root.querySelectorAll('[data-annotation-repair]').forEach((button) => button.addEventListener('click', () => beginAnnotationRepair(button.dataset.annotationRepair)));

    root.querySelectorAll('[data-card-action]').forEach((button) => {
      button.addEventListener('click', () => handleCardAction(button.dataset.cardAction, button.dataset.id));
    });

    root.getElementById('ifg-expedition-form')?.addEventListener('submit', saveExpeditionFromForm);
    root.getElementById('ifg-cancel-expedition-edit')?.addEventListener('click', () => {
      selectedExpeditionId = null;
      render();
    });
    root.querySelectorAll('[data-expedition-action]').forEach((button) => {
      button.addEventListener('click', () => handleExpeditionAction(button.dataset.expeditionAction, button.dataset.id));
    });

    root.getElementById('ifg-export-menu')?.addEventListener('click', () => {
      const panel = root.getElementById('ifg-export-panel');
      if (panel) panel.hidden = !panel.hidden;
    });

    root.querySelectorAll('[data-export]').forEach((button) => {
      button.addEventListener('click', () => {
        if (button.dataset.export === 'json') exportJson();
        else if (button.dataset.export === 'portable') exportPortableArchive();
        else if (button.dataset.export === 'csv') exportCsv();
        else if (button.dataset.export === 'html') exportHtml();
        else if (button.dataset.export === 'evidence') exportEvidenceArchive();
        else exportMarkdown();
      });
    });

    root.getElementById('ifg-import-trigger')?.addEventListener('click', () => root.getElementById('ifg-import-file')?.click());
    root.getElementById('ifg-import-file')?.addEventListener('change', importJson);

    const search = root.getElementById('ifg-archive-search');
    const typeFilter = root.getElementById('ifg-type-filter');
    const confidenceFilter = root.getElementById('ifg-confidence-filter');
    const revisitFilter = root.getElementById('ifg-revisit-filter');
    const expeditionFilter = root.getElementById('ifg-expedition-filter');
    [search, typeFilter, confidenceFilter, revisitFilter, expeditionFilter].forEach((control) => control?.addEventListener('input', filterArchive));

    root.querySelectorAll('[data-theme-choice]').forEach((button) => {
      button.addEventListener('click', () => {
        settings.theme = button.dataset.themeChoice;
        persistSettings();
        render();
      });
    });

    root.querySelectorAll('[data-workspace-mode]').forEach((button)=>button.addEventListener('click',()=>setWorkspaceMode(button.dataset.workspaceMode)));
    root.getElementById('ifg-motion-setting')?.addEventListener('change',(event)=>{settings.reducedMotion=event.currentTarget.checked;persistSettings();render();});
    root.getElementById('ifg-text-scale')?.addEventListener('input',(event)=>{settings.textScale=Number(event.currentTarget.value);persistSettings();render();});
    root.getElementById('ifg-show-onboarding')?.addEventListener('click',()=>{settings.onboardingComplete=false;persistSettings();render();});
    root.getElementById('ifg-onboarding-close')?.addEventListener('click',completeOnboarding);
    root.querySelectorAll('[data-onboarding-mode]').forEach((button)=>button.addEventListener('click',()=>{setWorkspaceMode(button.dataset.onboardingMode);completeOnboarding();}));
    root.getElementById('ifg-command-close')?.addEventListener('click',()=>{commandPaletteOpen=false;render();});
    root.getElementById('ifg-command-search')?.addEventListener('input',(event)=>{commandQuery=event.currentTarget.value;render();setTimeout(()=>{const input=root.getElementById('ifg-command-search');if(input){input.focus();input.setSelectionRange(input.value.length,input.value.length);}},0);});
    root.querySelectorAll('[data-command]').forEach((button)=>button.addEventListener('click',()=>runCommand(button.dataset.command)));
    root.getElementById('ifg-undo-delete')?.addEventListener('click',undoDelete);
    root.getElementById('ifg-dismiss-undo')?.addEventListener('click',clearUndo);

    root.getElementById('ifg-cabinet-setting')?.addEventListener('change', (event) => {
      settings.cabinetMode = event.currentTarget.checked;
      persistSettings();
      render();
    });
    root.getElementById('ifg-sensitive-setting')?.addEventListener('change', (event) => {
      settings.sensitiveWarnings = event.currentTarget.checked;
      persistSettings();
      render();
    });
    root.getElementById('ifg-lens-setting')?.addEventListener('change', (event) => {
      if (event.currentTarget.checked !== settings.lensActive) toggleHabitatLens();
    });

    root.querySelectorAll('[data-select-specimen]').forEach((control) => control.addEventListener('change', () => toggleSpecimenSelection(control.dataset.selectSpecimen, control.checked)));
    root.getElementById('ifg-select-visible')?.addEventListener('change', (event) => selectVisibleSpecimens(event.currentTarget.checked));
    root.getElementById('ifg-run-batch')?.addEventListener('click', runBatchAction);
    root.getElementById('ifg-add-taxonomy')?.addEventListener('click', addCustomTaxonomy);
    root.querySelectorAll('[data-remove-taxonomy]').forEach((button) => button.addEventListener('click', () => removeCustomTaxonomy(button.dataset.removeTaxonomy, button.dataset.value)));
    root.querySelectorAll('[data-visit-url]').forEach((button) => button.addEventListener('click', () => { const target=safeExternalUrl(button.dataset.visitUrl); if(target)window.open(target, '_blank', 'noopener,noreferrer'); else showToast('That source URL is not a safe HTTP or HTTPS address.'); }));

    root.querySelectorAll('[data-archive-page]').forEach((button)=>button.addEventListener('click',()=>{settings.archivePage=Number(button.dataset.archivePage)||1;persistSettings();render();}));
    root.getElementById('ifg-create-restore')?.addEventListener('click',()=>createRestorePoint('Manual restore point'));
    root.querySelectorAll('[data-restore-point]').forEach((button)=>button.addEventListener('click',()=>restoreFromPoint(button.dataset.restorePoint)));
    root.querySelectorAll('[data-delete-restore]').forEach((button)=>button.addEventListener('click',()=>deleteRestorePoint(button.dataset.deleteRestore)));
    root.getElementById('ifg-repair-archive')?.addEventListener('click', repairArchive);
    root.getElementById('ifg-validate-archive')?.addEventListener('click', validateArchive);
    root.getElementById('ifg-verify-integrity')?.addEventListener('click', verifyEvidenceIntegrity);
    root.getElementById('ifg-clear-archive')?.addEventListener('click', clearArchive);
  }
  function toggleSpecimenSelection(id, checked) { if (checked) selectedSpecimenIds.add(id); else selectedSpecimenIds.delete(id); render(); }
  function selectVisibleSpecimens(checked) { root.querySelectorAll('.ifg-specimen-card:not([hidden])').forEach((card)=>{if(checked)selectedSpecimenIds.add(card.dataset.cardId);else selectedSpecimenIds.delete(card.dataset.cardId);}); render(); }
  function runBatchAction() {
    const action=root.getElementById('ifg-batch-action')?.value || ''; const ids=[...selectedSpecimenIds].filter((id)=>state.specimens.some((item)=>item.id===id)); if(!action||!ids.length){showToast('Select specimens and a batch action first.');return;}
    if(action==='delete'){if(!confirm(`Delete ${ids.length} selected specimens? You can undo this for 20 seconds.`))return; prepareUndo(ids.length); ids.forEach((id)=>removeSpecimenWithoutPrompt(id)); selectedSpecimenIds.clear(); persistState();render();showToast('Selected specimens deleted.');return;}
    if(action==='tag'){const value=prompt('Tag to add to selected specimens:','');if(!value)return;state.specimens.forEach((item)=>{if(ids.includes(item.id))item.tags=[...new Set([...(item.tags||[]),value.trim()])];});}
    if(action==='expedition'){const options=state.expeditions.map((item,index)=>`${index+1}. ${item.name}`).join('\n');const answer=prompt(`Enter expedition number, or 0 for none:\n${options}`,'0');if(answer===null)return;const expedition=state.expeditions[Number(answer)-1];state.specimens.forEach((item)=>{if(ids.includes(item.id))item.expeditionId=expedition?.id||'';});}
    if(action==='revisit'){const value=prompt('Revisit date in YYYY-MM-DD format. Leave blank to clear:','');if(value===null)return;state.specimens.forEach((item)=>{if(ids.includes(item.id))item.revisitOn=value.trim();});}
    if(action==='archive'){state.specimens.forEach((item)=>{if(ids.includes(item.id))item.archived=true;});}
    const now=new Date().toISOString();state.specimens.forEach((item)=>{if(ids.includes(item.id))item.updatedAt=now;});persistState();render();showToast(`${ids.length} specimens updated.`);
  }
  function removeSpecimenWithoutPrompt(id) { state.specimens=state.specimens.filter((item)=>item.id!==id).map((item)=>({...item,parentSpecimenId:item.parentSpecimenId===id?'':item.parentSpecimenId,relationships:(item.relationships||[]).filter((link)=>link.targetId!==id)}));removePageMark(id); }
  function addCustomTaxonomy() { const key=root.getElementById('ifg-taxonomy-category')?.value;const value=root.getElementById('ifg-taxonomy-value')?.value?.trim();if(!key||!value)return;if(taxonomyOptions(key).some((item)=>item.toLowerCase()===value.toLowerCase())){showToast('That taxonomy term already exists.');return;}state.customTaxonomy[key]=[...(state.customTaxonomy[key]||[]),value];persistState();render();showToast('Custom taxonomy term added.'); }
  function removeCustomTaxonomy(key,value) { state.customTaxonomy[key]=(state.customTaxonomy[key]||[]).filter((item)=>item!==value);persistState();render();showToast('Custom taxonomy term removed. Existing specimens keep their value.'); }

  function toggleWorkspaceMode() { setWorkspaceMode(settings.workspaceMode === 'advanced' ? 'easy' : 'advanced'); }
  function setWorkspaceMode(mode) { settings.workspaceMode=mode==='advanced'?'advanced':'easy';if(settings.workspaceMode==='easy'&&!['observe','page','archive','settings'].includes(settings.tab))settings.tab='observe';persistSettings();render(); }
  function completeOnboarding() { settings.onboardingComplete=true;persistSettings();render(); }
  function onboardingPanel() { return `<div class="ifg-modal-backdrop"><section class="ifg-onboarding" role="dialog" aria-modal="true" aria-labelledby="ifg-welcome"><div class="ifg-onboarding-symbol">◎</div><div class="ifg-eyebrow">WELCOME TO THE FIELD GUIDE</div><h2 id="ifg-welcome">Observe before interpreting</h2><p>Collect a page, selected text, or interface element. Record what is present separately from what you think it means. Everything stays local unless you export it.</p><div class="ifg-onboarding-steps"><span><b>1</b> Mark</span><span><b>2</b> Describe</span><span><b>3</b> Preserve</span></div><div class="ifg-onboarding-actions"><button type="button" class="ifg-button primary" data-onboarding-mode="easy">Start in easy mode</button><button type="button" class="ifg-button" data-onboarding-mode="advanced">Use advanced mode</button><button type="button" class="ifg-button ghost" id="ifg-onboarding-close">Keep current mode</button></div></section></div>`; }
  function commandPalette() { const commands=availableCommands().filter((item)=>!commandQuery||`${item.label} ${item.hint}`.toLowerCase().includes(commandQuery.toLowerCase()));return `<div class="ifg-modal-backdrop command"><section class="ifg-command-palette" role="dialog" aria-modal="true" aria-label="Command palette"><div class="ifg-command-head"><input id="ifg-command-search" type="search" value="${escapeAttr(commandQuery)}" placeholder="Search commands…" aria-label="Search commands"><button type="button" id="ifg-command-close" aria-label="Close">×</button></div><div class="ifg-command-list">${commands.map((item)=>`<button type="button" data-command="${item.id}"><span>${item.icon}</span><b>${escapeHtml(item.label)}</b><small>${escapeHtml(item.hint)}</small></button>`).join('') || '<p>No matching commands.</p>'}</div><footer>Alt + Shift + P · Escape to close</footer></section></div>`; }
  function availableCommands() { return [
    {id:'new-note',icon:'✎',label:'New field note',hint:'Observe the current page'},
    {id:'highlight',icon:'▰',label:'Highlight selected text',hint:'Capture the current browser selection'},
    {id:'mark',icon:'⌖',label:'Mark an element',hint:'Attach a note to an interface'},
    {id:'archive',icon:'□',label:'Open specimen cabinet',hint:'Search and organize the archive'},
    {id:'lens',icon:'⌁',label:'Toggle Habitat Lens',hint:'Inspect visible page structure'},
    {id:'expedition',icon:'◇',label:'Open expeditions',hint:'Continue a structured investigation'},
    {id:'export',icon:'⇩',label:'Export JSON backup',hint:'Create a portable archive file'},
    {id:'mode',icon:'↔',label:`Switch to ${settings.workspaceMode==='advanced'?'easy':'advanced'} mode`,hint:'Change workspace complexity'},
    {id:'settings',icon:'⚙',label:'Open settings',hint:'Appearance, storage, accessibility'}
  ]; }
  function runCommand(id) { commandPaletteOpen=false;commandQuery='';if(id==='new-note')startDraft('page');else if(id==='highlight')handleCaptureAction('highlight');else if(id==='mark')handleCaptureAction('mark-element');else if(id==='archive'){settings.tab='archive';setDrawer(true);}else if(id==='lens')toggleHabitatLens();else if(id==='expedition'){settings.workspaceMode='advanced';settings.tab='expeditions';setDrawer(true);}else if(id==='export')exportJson();else if(id==='mode')toggleWorkspaceMode();else if(id==='settings'){settings.tab='settings';setDrawer(true);}persistSettings();render(); }
  function undoBar() { const count=undoSnapshot?.deletedCount||1;return `<div class="ifg-undo-bar" role="status"><span><b>${count} specimen${count===1?'':'s'} deleted</b><small>Undo remains available briefly.</small></span><button type="button" id="ifg-undo-delete">Undo</button><button type="button" id="ifg-dismiss-undo" aria-label="Dismiss">×</button></div>`; }
  function prepareUndo(count=1) { clearTimeout(undoTimer);undoSnapshot={state:structuredCloneSafe(state),deletedCount:count};undoTimer=setTimeout(clearUndo,20000); }
  function undoDelete() { if(!undoSnapshot)return;state=normalizeImportedState(undoSnapshot.state);clearUndo(false);persistState();restoreAnnotations();render();showToast('Deletion undone.'); }
  function clearUndo(shouldRender=true) { clearTimeout(undoTimer);undoSnapshot=null;if(shouldRender)render(); }

  function toggleCabinetMode() {
    settings.cabinetMode = !settings.cabinetMode;
    if (settings.cabinetMode) settings.tab = 'archive';
    persistSettings();
    render();
  }

  function checkPageNow() {
    const result = recordPageCheckpoint(true);
    render();
    if (result.baselineCreated) showToast('Page baseline created.');
    else if (result.comparison.status === 'changed') showToast('Change recorded as a new checkpoint.');
    else showToast('Visit recorded. No meaningful change detected.');
  }

  async function attachEvidence(event) {
    syncActiveDraftFromForm();
    const input = event.currentTarget;
    const files = [...(input?.files || [])];
    if (!files.length) return;
    const accepted = [];
    for (const file of files) {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { showToast(`${file.name} is not a supported image.`); continue; }
      if (file.size > 4 * 1024 * 1024) { showToast(`${file.name} is larger than 4 MB.`); continue; }
      const dataUrl = await fileToDataUrl(file);
      accepted.push(await createEvidenceRecord({ name: file.name, kind: 'image', mime: file.type, size: file.size, dataUrl, captureMethod: 'User-attached image', sourceUrl: location.href }));
    }
    activeDraft.evidence = [...(activeDraft.evidence || []), ...accepted].slice(0, 16);
    if (input) input.value = '';
    render();
    if (accepted.length) showToast(`${accepted.length} evidence image${accepted.length === 1 ? '' : 's'} attached and hashed.`);
  }

  async function handleEvidenceAction(action) {
    syncActiveDraftFromForm();
    if (evidenceCaptureBusy && !['wayback','export-draft'].includes(action)) return;
    if (action === 'wayback') { window.open(`https://web.archive.org/web/*/${encodeURIComponent(location.href)}`, '_blank', 'noopener,noreferrer'); return; }
    if (action === 'export-draft') { exportDraftEvidence(); return; }
    if (!confirmSensitiveCapture()) return;
    evidenceCaptureBusy = true;
    showToast('Preparing local evidence…', 1800);
    try {
      let record = null;
      if (action === 'viewport') record = await captureViewportEvidence();
      if (action === 'element') record = await captureElementImageEvidence();
      if (action === 'html') record = await captureHtmlFragmentEvidence();
      if (action === 'text') record = await captureReadableTextEvidence();
      if (action === 'metadata') record = await capturePageMetadataEvidence();
      if (action === 'resources') record = await captureResourceManifestEvidence();
      if (record) {
        activeDraft.evidence = [...(activeDraft.evidence || []), record].slice(0, 16);
        render();
        showToast(`${evidenceKindLabel(record.kind)} preserved with integrity metadata.`);
      }
    } catch (error) {
      console.error(`${APP_NAME}: evidence capture failed`, error);
      showToast('That evidence capture could not be completed on this page.');
    } finally { evidenceCaptureBusy = false; }
  }

  async function createEvidenceRecord(values) {
    const item = normalizeEvidence({ id: makeId(), createdAt: new Date().toISOString(), sourceUrl: location.href, ...values });
    const payload = item.dataUrl || item.content || JSON.stringify(item.meta || {});
    item.hash = await sha256(payload);
    item.hashAlgorithm = item.hash ? 'SHA-256' : '';
    item.size = evidencePayloadSize(item);
    return item;
  }

  async function sha256(value) {
    const text = String(value || '');
    try {
      if (crypto?.subtle) {
        const bytes = new TextEncoder().encode(text);
        const digest = await crypto.subtle.digest('SHA-256', bytes);
        return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
      }
    } catch {}
    try { return sha256Fallback(text); } catch { return ''; }
  }

  function sha256Fallback(value) {
    const bytes = new TextEncoder().encode(value);
    const bitLength = bytes.length * 8;
    const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64;
    const padded = new Uint8Array(paddedLength);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    const view = new DataView(padded.buffer);
    view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000), false);
    view.setUint32(paddedLength - 4, bitLength >>> 0, false);
    const k = new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
    const h = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
    const w = new Uint32Array(64);
    const rotr = (x,n) => (x >>> n) | (x << (32 - n));
    for (let offset = 0; offset < paddedLength; offset += 64) {
      for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4, false);
      for (let i = 16; i < 64; i += 1) {
        const s0 = rotr(w[i-15],7) ^ rotr(w[i-15],18) ^ (w[i-15] >>> 3);
        const s1 = rotr(w[i-2],17) ^ rotr(w[i-2],19) ^ (w[i-2] >>> 10);
        w[i] = (w[i-16] + s0 + w[i-7] + s1) >>> 0;
      }
      let [a,b,c,d,e,f,g,hh] = h;
      for (let i = 0; i < 64; i += 1) {
        const s1 = rotr(e,6) ^ rotr(e,11) ^ rotr(e,25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (hh + s1 + ch + k[i] + w[i]) >>> 0;
        const s0 = rotr(a,2) ^ rotr(a,13) ^ rotr(a,22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (s0 + maj) >>> 0;
        hh=g; g=f; f=e; e=(d+t1)>>>0; d=c; c=b; b=a; a=(t1+t2)>>>0;
      }
      h[0]=(h[0]+a)>>>0; h[1]=(h[1]+b)>>>0; h[2]=(h[2]+c)>>>0; h[3]=(h[3]+d)>>>0; h[4]=(h[4]+e)>>>0; h[5]=(h[5]+f)>>>0; h[6]=(h[6]+g)>>>0; h[7]=(h[7]+hh)>>>0;
    }
    return [...h].map((value) => value.toString(16).padStart(8,'0')).join('');
  }

  function evidenceTargetElement() {
    const selectors = [...new Set([...(activeDraft.selectorCandidates || []), activeDraft.selector].filter(Boolean))];
    for (const selector of selectors) { try { const element=document.querySelector(selector); if (element && !host.contains(element) && !lensLayer.contains(element)) return element; } catch {} }
    return document.querySelector('main,article,[role="main"]') || document.body;
  }

  async function captureViewportEvidence() {
    const dataUrl = await renderDomSnapshot(document.body, { viewport: true });
    const svgFallback = dataUrl.startsWith('data:image/svg+xml');
    return createEvidenceRecord({ name: `Viewport ${dateStamp()}.${svgFallback ? 'svg' : 'png'}`, kind: 'viewport-image', mime: svgFallback ? 'image/svg+xml' : 'image/png', dataUrl, captureMethod: svgFallback ? 'Best-effort DOM viewport rendering (SVG fallback)' : 'Best-effort DOM viewport rendering', meta: { width: innerWidth, height: innerHeight, scrollX, scrollY, svgFallback } });
  }

  async function captureElementImageEvidence() {
    const target = evidenceTargetElement();
    if (!target) throw new Error('No capture element');
    const dataUrl = await renderDomSnapshot(target, { viewport: false });
    const svgFallback = dataUrl.startsWith('data:image/svg+xml');
    return createEvidenceRecord({ name: `${slugify(describeElement(target)) || 'element'}-${dateStamp()}.${svgFallback ? 'svg' : 'png'}`, kind: 'element-image', mime: svgFallback ? 'image/svg+xml' : 'image/png', dataUrl, captureMethod: svgFallback ? 'Best-effort DOM element rendering (SVG fallback)' : 'Best-effort DOM element rendering', meta: { selector: buildSelector(target), anchor: buildElementAnchor(target), svgFallback } });
  }

  async function renderDomSnapshot(target, options = {}) {
    const viewport = Boolean(options.viewport);
    const width = Math.max(1, Math.min(2400, viewport ? innerWidth : Math.ceil(target.getBoundingClientRect().width || target.scrollWidth || 800)));
    const height = Math.max(1, Math.min(2400, viewport ? innerHeight : Math.ceil(target.getBoundingClientRect().height || target.scrollHeight || 600)));
    const clone = target.cloneNode(true);
    inlineComputedStyles(target, clone, 1300);
    sanitizeSnapshotClone(clone);
    let body;
    if (viewport) {
      body = `<div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:${width}px;height:${height}px;overflow:hidden;background:${escapeAttr(getComputedStyle(document.body).backgroundColor || '#fff')}"><div style="position:absolute;left:${-scrollX}px;top:${-scrollY}px;width:${Math.max(document.documentElement.scrollWidth,width)}px">${new XMLSerializer().serializeToString(clone)}</div></div>`;
    } else {
      body = `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${width}px;height:${height}px;overflow:hidden;background:${escapeAttr(getComputedStyle(target).backgroundColor || '#fff')}">${new XMLSerializer().serializeToString(clone)}</div>`;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%">${body}</foreignObject></svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      const image = await loadImage(url);
      const canvas = document.createElement('canvas'); canvas.width=width; canvas.height=height;
      const context=canvas.getContext('2d'); context.fillStyle=getComputedStyle(target).backgroundColor || '#fff'; context.fillRect(0,0,width,height); context.drawImage(image,0,0,width,height);
      try { return canvas.toDataURL('image/png', .92); }
      catch (error) {
        if (error?.name !== 'SecurityError') throw error;
        const encoded = btoa(unescape(encodeURIComponent(svg)));
        return `data:image/svg+xml;base64,${encoded}`;
      }
    } finally { URL.revokeObjectURL(url); }
  }

  function inlineComputedStyles(source, clone, limit = 1000) {
    const queue=[[source,clone]]; let count=0;
    const props=['display','position','box-sizing','width','height','min-width','min-height','max-width','max-height','margin','padding','border','border-radius','background','background-color','color','font','font-family','font-size','font-weight','font-style','line-height','letter-spacing','text-align','text-decoration','text-transform','white-space','overflow','opacity','transform','flex','flex-direction','flex-wrap','align-items','justify-content','gap','grid-template-columns','grid-template-rows','list-style','box-shadow'];
    while (queue.length && count<limit) {
      const [a,b]=queue.shift(); count+=1;
      if (a.nodeType===Node.ELEMENT_NODE && b.nodeType===Node.ELEMENT_NODE) {
        const style=getComputedStyle(a); b.setAttribute('style',props.map((prop)=>`${prop}:${style.getPropertyValue(prop)}`).join(';'));
        if (a instanceof HTMLInputElement) b.setAttribute('value', a.type==='password' ? '' : a.value);
        if (a instanceof HTMLTextAreaElement) b.textContent=a.value;
      }
      const ac=[...a.childNodes], bc=[...b.childNodes]; for (let i=0;i<Math.min(ac.length,bc.length);i+=1) queue.push([ac[i],bc[i]]);
    }
  }

  function sanitizeSnapshotClone(clone) {
    clone.querySelectorAll?.('script,noscript,iframe,object,embed').forEach((node)=>node.remove());
    clone.querySelectorAll?.('img').forEach((image)=>{ try { const url=new URL(image.getAttribute('src')||'',location.href); if (url.origin!==location.origin && !url.href.startsWith('data:')) { const replacement=document.createElement('span'); replacement.textContent='[external image omitted]'; image.replaceWith(replacement); } } catch {} });
    clone.querySelectorAll?.(`#${UI_ID},#${LENS_LAYER_ID},.${HIGHLIGHT_CLASS},.${ELEMENT_CLASS}`).forEach((node)=>{ node.classList?.remove(HIGHLIGHT_CLASS,ELEMENT_CLASS); node.removeAttribute?.(MARK_ATTR); if (node.id===UI_ID || node.id===LENS_LAYER_ID) node.remove(); });
  }

  function loadImage(url) { return new Promise((resolve,reject)=>{ const image=new Image(); image.onload=()=>resolve(image); image.onerror=()=>reject(new Error('Snapshot image rendering failed')); image.src=url; }); }

  async function captureHtmlFragmentEvidence() {
    const target=evidenceTargetElement(); const clone=target.cloneNode(true); sanitizePreservedHtml(clone);
    const content=`<!-- Captured ${new Date().toISOString()} from ${location.href} -->\n${clone.outerHTML}`.slice(0,600000);
    return createEvidenceRecord({ name:`${slugify(describeElement(target)) || 'fragment'}-${dateStamp()}.html`,kind:'html-fragment',mime:'text/html',content,captureMethod:'Sanitized HTML fragment',meta:{selector:buildSelector(target),truncated:content.length>=600000} });
  }

  function sanitizePreservedHtml(clone) {
    clone.querySelectorAll?.('script,noscript').forEach((node)=>node.remove());
    clone.querySelectorAll?.('input').forEach((input)=>{ input.removeAttribute('value'); if (input.type==='password') input.setAttribute('data-ifg-redacted','password'); });
    clone.querySelectorAll?.('textarea').forEach((node)=>node.textContent='');
    clone.querySelectorAll?.('[contenteditable]').forEach((node)=>node.removeAttribute('contenteditable'));
    clone.querySelectorAll?.(`[${MARK_ATTR}]`).forEach((node)=>node.removeAttribute(MARK_ATTR));
  }

  async function captureReadableTextEvidence() {
    const target=document.querySelector('main,article,[role="main"]') || document.body;
    const content=(target.innerText || target.textContent || '').replace(/\n{3,}/g,'\n\n').trim().slice(0,220000);
    return createEvidenceRecord({ name:`readable-text-${dateStamp()}.txt`,kind:'readable-text',mime:'text/plain',content,captureMethod:'Visible text extraction',meta:{characters:content.length,truncated:content.length>=220000} });
  }

  async function capturePageMetadataEvidence() {
    const meta={capturedAt:new Date().toISOString(),url:location.href,canonicalUrl:getCanonicalUrl(),title:document.title,description:document.querySelector('meta[name="description"]')?.content || '',language:document.documentElement.lang || '',referrer:document.referrer || '',viewport:{width:innerWidth,height:innerHeight},document:{scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight},counts:{links:document.links.length,images:document.images.length,headings:document.querySelectorAll('h1,h2,h3,h4,h5,h6').length,forms:document.forms.length}};
    return createEvidenceRecord({ name:`page-metadata-${dateStamp()}.json`,kind:'page-metadata',mime:'application/json',content:JSON.stringify(meta,null,2),captureMethod:'Document metadata snapshot',meta });
  }

  async function captureResourceManifestEvidence() {
    const rows=[]; const selectors=[['script[src]','script','src'],['link[href]','link','href'],['img[src]','image','src'],['iframe[src]','frame','src'],['video[src],audio[src],source[src]','media','src']];
    selectors.forEach(([selector,type,attr])=>document.querySelectorAll(selector).forEach((element)=>{ if (rows.length>=1200) return; const raw=element.getAttribute(attr)||''; let url=''; try{url=new URL(raw,location.href).href}catch{url=raw} let hostname=''; try{hostname=new URL(url).hostname}catch{} rows.push({type,tag:element.tagName.toLowerCase(),url,hostname,external:Boolean(hostname&&hostname!==location.hostname),integrity:element.getAttribute('integrity')||'',crossorigin:element.getAttribute('crossorigin')||''}); }));
    const content=JSON.stringify({capturedAt:new Date().toISOString(),sourceUrl:location.href,resources:rows},null,2);
    return createEvidenceRecord({ name:`resource-manifest-${dateStamp()}.json`,kind:'resource-manifest',mime:'application/json',content,captureMethod:'DOM-linked resource inventory',meta:{count:rows.length,externalDomains:[...new Set(rows.filter((row)=>row.external).map((row)=>row.hostname))].sort()} });
  }

  function previewEvidence(id) {
    const item=(activeDraft.evidence || []).find((evidence)=>evidence.id===id); if (!item) return;
    if (item.dataUrl) { window.open(item.dataUrl,'_blank','noopener,noreferrer'); return; }
    downloadText(item.name || `evidence-${id}.txt`, item.content || JSON.stringify(item.meta,null,2), item.mime || 'text/plain');
  }

  function exportDraftEvidence() {
    const payload={format:'internet-field-guide-evidence-index',version:1,exportedAt:new Date().toISOString(),specimen:{id:activeDraft.id||'',title:activeDraft.title,url:activeDraft.url},externalArchiveUrl:activeDraft.externalArchiveUrl || '',evidence:(activeDraft.evidence||[]).map(evidenceIndexEntry)};
    downloadText(`ifg-evidence-${slugify(activeDraft.title)||'draft'}-${dateStamp()}.json`,JSON.stringify(payload,null,2),'application/json');
  }

  function evidenceIndexEntry(item) { return {id:item.id,name:item.name,kind:item.kind,mime:item.mime,size:evidencePayloadSize(item),createdAt:item.createdAt,sourceUrl:item.sourceUrl,captureMethod:item.captureMethod,hash:item.hash,hashAlgorithm:item.hashAlgorithm,notes:item.notes,meta:item.meta}; }

  function removeEvidence(id) {
    syncActiveDraftFromForm();
    activeDraft.evidence = (activeDraft.evidence || []).filter((item) => item.id !== id);
    render();
  }

  function syncActiveDraftFromForm() {
    const formNode = root.getElementById('ifg-specimen-form');
    if (!formNode) return;
    const form = new FormData(formNode);
    const read = (name, fallback = '') => String(form.get(name) ?? fallback);
    activeDraft = {
      ...activeDraft,
      title: read('title', activeDraft.title),
      observation: read('observation', activeDraft.observation),
      interpretation: read('interpretation', activeDraft.interpretation),
      fieldMark: read('fieldMark', activeDraft.fieldMark),
      confidence: read('confidence', activeDraft.confidence),
      rarity: read('rarity', activeDraft.rarity),
      revisitOn: read('revisitOn', activeDraft.revisitOn),
      habitat: read('habitat', activeDraft.habitat),
      condition: read('condition', activeDraft.condition),
      behavior: read('behavior', activeDraft.behavior),
      specimenType: read('specimenType', activeDraft.specimenType),
      expeditionId: read('expeditionId', activeDraft.expeditionId),
      tags: read('tags', (activeDraft.tags || []).join(', ')).split(',').map((tag) => tag.trim()).filter(Boolean),
      alternatives: read('alternatives', activeDraft.alternatives),
      questions: read('questions', activeDraft.questions),
      externalArchiveUrl: read('externalArchiveUrl', activeDraft.externalArchiveUrl || ''),
      preservationNotes: read('preservationNotes', activeDraft.preservationNotes || '')
    };
  }

  function removeRelationshipFromDraft(id) {
    syncActiveDraftFromForm();
    activeDraft.relationships = (activeDraft.relationships || []).filter((link) => link.id !== id);
    render();
    showToast('Relationship removed from this draft. Save to keep the change.');
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('File read failed'));
      reader.readAsDataURL(file);
    });
  }

  function installEventHandlers() {
    document.addEventListener('click', onDocumentClick, true);
    document.addEventListener('keydown', onKeydown, true);
    addEventListener('resize', () => settings.lensActive && renderLensOverlays(), { passive: true });
    addEventListener('scroll', () => {
      if (!settings.lensActive) return;
      clearTimeout(lensScanTimer);
      lensScanTimer = setTimeout(renderLensOverlays, 40);
    }, { passive: true, capture: true });
  }

  function onDocumentClick(event) {
    if (event.composedPath().includes(host)) return;

    if (repairMode?.type === 'element') {
      event.preventDefault();
      event.stopPropagation();
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target === document.documentElement || target === document.body) { showToast('Choose a specific replacement element.'); return; }
      completeElementRepair(repairMode.id, target);
      return;
    }

    if (markElementMode) {
      event.preventDefault();
      event.stopPropagation();
      const target = event.target instanceof Element ? event.target : null;
      if (!target || target === document.documentElement || target === document.body) {
        showToast('Choose a specific page element.');
        return;
      }
      markElementMode = false;
      document.documentElement.classList.remove('ifg-mark-element-mode');
      const selector = buildSelector(target);
      activeDraft = createCaptureDraft({
        annotationType: 'element',
        title: describeElement(target),
        selector,
        selectorCandidates: buildSelectorCandidates(target),
        elementAnchor: buildElementAnchor(target),
        observation: `A ${describeElement(target).toLowerCase()} appears on the page.`
      });
      selectedSpecimenId = null;
      settings.tab = 'observe';
      setDrawer(true);
      render();
      flashTarget(target);
      return;
    }

    const marked = event.target instanceof Element ? event.target.closest(`[${MARK_ATTR}]`) : null;
    if (marked) {
      const id = marked.getAttribute(MARK_ATTR);
      if (id) {
        event.preventDefault();
        event.stopPropagation();
        openSpecimen(id);
      }
    }
  }

  function onKeydown(event) {
    if (event.altKey && event.shiftKey && event.key.toLowerCase() === 'p') { event.preventDefault(); commandPaletteOpen=!commandPaletteOpen; render(); if(commandPaletteOpen)setTimeout(()=>root.getElementById('ifg-command-search')?.focus(),0); return; }
    if (event.key === 'Escape' && commandPaletteOpen) { commandPaletteOpen=false; render(); return; }
    if (event.altKey && event.shiftKey && event.key.toLowerCase() === 'l') {
      event.preventDefault();
      toggleHabitatLens();
      return;
    }
    if (event.altKey && event.shiftKey && event.key.toLowerCase() === 'g') {
      event.preventDefault();
      setDrawer(!settings.drawerOpen);
    }
    if (event.key === 'Escape' && (markElementMode || repairMode)) {
      markElementMode = false;
      repairMode = null;
      document.documentElement.classList.remove('ifg-mark-element-mode');
      showToast('Element selection cancelled.');
      render();
    }
  }

  function setDrawer(open) {
    settings.drawerOpen = open;
    persistSettings();
    render();
    if (open) setTimeout(() => root.querySelector('.ifg-nav-button.active')?.focus(), 0);
    else setTimeout(() => root.getElementById('ifg-toggle')?.focus(), 0);
  }

  function handleCaptureAction(action) {
    if (!confirmSensitiveCapture()) return;
    if (action === 'habitat-lens') {
      settings.tab = 'lens';
      settings.drawerOpen = true;
      persistSettings();
      if (!settings.lensActive) startHabitatLens(); else render();
      return;
    }
    if (action === 'page-note') {
      startDraft('page');
      return;
    }
    if (action === 'capture-page') {
      const snapshot = capturePageSnapshot();
      activeDraft = createCaptureDraft({
        annotationType: 'capture',
        title: document.title || location.hostname,
        observation: `Page captured at ${formatDateTime(snapshot.capturedAt)}. The page contained approximately ${snapshot.wordCount.toLocaleString()} words, ${snapshot.linkCount} links, and ${snapshot.imageCount} images.`,
        specimenType: 'Technical artifact'
      });
      selectedSpecimenId = null;
      recordPageCheckpoint(false);
      render();
      return;
    }
    if (action === 'highlight') {
      captureSelection();
      return;
    }
    if (action === 'mark-element') {
      markElementMode = !markElementMode;
      document.documentElement.classList.toggle('ifg-mark-element-mode', markElementMode);
      if (markElementMode) {
        setDrawer(false);
        showToast('Click the page element you want to mark. Press Esc to cancel.', 4200);
      } else {
        render();
      }
    }
  }


  function toggleHabitatLens() {
    if (settings.lensActive) stopHabitatLens(); else startHabitatLens();
  }

  function startHabitatLens(openDrawer = true) {
    settings.lensActive = true;
    if (openDrawer) { settings.drawerOpen = true; settings.tab = 'lens'; }
    persistSettings();
    lensLayer.style.display = 'block';
    scanHabitat(false);
    if (!lensMutationObserver) {
      lensMutationObserver = new MutationObserver((mutations) => {
        const relevant = mutations.some((mutation) => mutation.target !== lensLayer && !lensLayer.contains(mutation.target) && mutation.target !== host && !host.contains(mutation.target));
        if (!relevant) return;
        clearTimeout(lensScanTimer);
        lensScanTimer = setTimeout(() => settings.lensActive && scanHabitat(false), 1100);
      });
      lensMutationObserver.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'disabled'] });
    }
    render();
    showToast('Habitat Lens active. Click a highlighted region to inspect it.');
  }

  function stopHabitatLens() {
    settings.lensActive = false;
    persistSettings();
    lensFindings = [];
    selectedLensFindingId = '';
    lensLayer.replaceChildren();
    lensLayer.style.display = 'none';
    lensMutationObserver?.disconnect();
    lensMutationObserver = null;
    render();
  }

  function lensLayerDescription(key) {
    return ({ controls: 'Links, buttons, inputs, and clickable regions', overlays: 'Fixed or sticky regions covering the viewport', accessibility: 'Missing names, labels, alt text, and heading structure', external: 'Resources loaded from other domains', hidden: 'DOM content suppressed or moved off-screen', broken: 'Broken images, placeholders, and empty destinations' })[key] || '';
  }

  function scanHabitat(announce = false) {
    if (!settings.lensActive) return;
    lensFindings = collectHabitatFindings();
    if (!lensFindings.some((item) => item.id === selectedLensFindingId)) selectedLensFindingId = '';
    renderLensOverlays();
    render();
    if (announce) showToast(`Habitat survey found ${lensFindings.length} observable regions.`);
  }

  function collectHabitatFindings() {
    const findings = [];
    const seen = new Set();
    const add = (element, layer, subtype, label, observation, extra = {}) => {
      if (!element || host.contains(element) || lensLayer.contains(element) || findings.length >= 450) return;
      const rect = element.getBoundingClientRect();
      if (!Number.isFinite(rect.width) || !Number.isFinite(rect.height)) return;
      const key = `${layer}:${subtype}:${buildSelector(element)}`;
      if (seen.has(key)) return;
      seen.add(key);
      findings.push({ id: `lens-${findings.length}-${fnv1a(key)}`, layer, subtype, label, observation, selector: buildSelector(element), tag: element.tagName?.toLowerCase() || '', role: element.getAttribute?.('role') || implicitRole(element), accessibleName: accessibleName(element), text: (element.innerText || element.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 240), href: resolveElementUrl(element), rect: { x: rect.x, y: rect.y, top: rect.top, left: rect.left, width: rect.width, height: rect.height, right: rect.right, bottom: rect.bottom }, element, ...extra });
    };

    if (settings.lensLayers.controls) {
      document.querySelectorAll('a[href],button,input,select,textarea,summary,[role="button"],[role="link"],[onclick],[tabindex]').forEach((element) => {
        if (!isElementVisible(element)) return;
        const rect = element.getBoundingClientRect();
        const role = element.getAttribute('role') || implicitRole(element);
        const name = accessibleName(element);
        const issues = [];
        if (!name && !['hidden', 'submit', 'reset'].includes(element.type)) issues.push('No accessible name was detected');
        if (rect.width < 24 || rect.height < 24) issues.push(`The interaction area is ${Math.round(rect.width)} × ${Math.round(rect.height)} pixels`);
        if (element.hasAttribute('onclick') && !['A','BUTTON','INPUT','SELECT','TEXTAREA','SUMMARY'].includes(element.tagName) && !element.getAttribute('role')) issues.push('A click handler is attached to a non-semantic element');
        const label = name || element.innerText?.trim().slice(0, 50) || `${element.tagName.toLowerCase()} control`;
        add(element, 'controls', issues.length ? 'control signal' : 'interactive control', label, `${role ? `Role: ${role}. ` : ''}${issues.length ? issues.join('. ') + '.' : `Interactive ${element.tagName.toLowerCase()} with a ${Math.round(rect.width)} × ${Math.round(rect.height)} pixel area.`}`);
      });
    }

    if (settings.lensLayers.overlays) {
      document.querySelectorAll('body *').forEach((element) => {
        if (!isElementVisible(element)) return;
        const style = getComputedStyle(element);
        if (!['fixed', 'sticky'].includes(style.position)) return;
        const rect = element.getBoundingClientRect();
        const area = Math.max(0, Math.min(innerWidth, rect.right) - Math.max(0, rect.left)) * Math.max(0, Math.min(innerHeight, rect.bottom) - Math.max(0, rect.top));
        const pct = innerWidth && innerHeight ? Math.round(area / (innerWidth * innerHeight) * 100) : 0;
        if (pct < 2 && rect.width < 180 && rect.height < 80) return;
        add(element, 'overlays', style.position, `${capitalize(style.position)} region`, `A ${style.position} element occupies approximately ${pct}% of the visible viewport and measures ${Math.round(rect.width)} × ${Math.round(rect.height)} pixels.`, { viewportPercent: pct });
      });
    }

    if (settings.lensLayers.accessibility) {
      document.querySelectorAll('img').forEach((element) => {
        if (!isElementVisible(element)) return;
        if (!element.hasAttribute('alt')) add(element, 'accessibility', 'missing alt', 'Image without alt attribute', `A visible image measuring ${Math.round(element.getBoundingClientRect().width)} × ${Math.round(element.getBoundingClientRect().height)} pixels has no alt attribute.`);
      });
      document.querySelectorAll('input:not([type="hidden"]),select,textarea').forEach((element) => {
        if (!isElementVisible(element)) return;
        if (!accessibleName(element)) add(element, 'accessibility', 'unlabeled form control', 'Unlabeled form control', `A visible ${element.tagName.toLowerCase()} control has no associated label, aria-label, or aria-labelledby name.`);
      });
      document.querySelectorAll('a[href],button,[role="button"],[role="link"]').forEach((element) => {
        if (isElementVisible(element) && !accessibleName(element)) add(element, 'accessibility', 'unnamed control', 'Control without accessible name', `A visible ${element.tagName.toLowerCase()} control has no detectable text or accessible name.`);
      });
    }

    if (settings.lensLayers.external) {
      document.querySelectorAll('script[src],iframe[src],img[src],video[src],audio[src],source[src],link[href]').forEach((element) => {
        const url = resolveElementUrl(element);
        if (!url) return;
        let parsed; try { parsed = new URL(url, location.href); } catch { return; }
        if (!/^https?:$/.test(parsed.protocol) || parsed.hostname === location.hostname) return;
        const rect = element.getBoundingClientRect();
        if (['SCRIPT','LINK'].includes(element.tagName) || isElementVisible(element)) add(element, 'external', element.tagName.toLowerCase(), parsed.hostname, `A ${element.tagName.toLowerCase()} resource is loaded from the external domain ${parsed.hostname}.`, { externalDomain: parsed.hostname, rect: { x: rect.x, y: rect.y, top: rect.top, left: rect.left, width: Math.max(rect.width, 12), height: Math.max(rect.height, 12), right: rect.right, bottom: rect.bottom } });
      });
    }

    if (settings.lensLayers.hidden) {
      document.querySelectorAll('[hidden],[aria-hidden="true"],body *').forEach((element) => {
        if (findings.length >= 450 || host.contains(element) || lensLayer.contains(element)) return;
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        const hiddenReason = element.hidden ? 'the hidden attribute' : element.getAttribute('aria-hidden') === 'true' ? 'aria-hidden=true' : style.display === 'none' ? 'display:none' : style.visibility === 'hidden' ? 'visibility:hidden' : Number(style.opacity) === 0 ? 'opacity:0' : (rect.right < -20 || rect.bottom < -20) ? 'off-screen positioning' : '';
        if (!hiddenReason || !(element.textContent || '').trim()) return;
        add(element, 'hidden', hiddenReason, 'Suppressed page content', `Content is present in the DOM but suppressed through ${hiddenReason}.`, { rect: { x: Math.max(4, rect.x), y: Math.max(4, rect.y), top: Math.max(4, rect.top), left: Math.max(4, rect.left), width: Math.max(20, rect.width), height: Math.max(20, rect.height), right: rect.right, bottom: rect.bottom } });
      });
    }

    if (settings.lensLayers.broken) {
      document.querySelectorAll('img').forEach((element) => { if (element.complete && element.naturalWidth === 0) add(element, 'broken', 'broken image', 'Broken image', `The image resource did not render and reports a natural width of zero.`); });
      document.querySelectorAll('a[href]').forEach((element) => { const href = element.getAttribute('href') || ''; if (/^(#|javascript:void\(0\)|javascript:;)$/i.test(href.trim())) add(element, 'broken', 'placeholder link', 'Placeholder link', `The link destination is “${href || '(empty)'}” rather than a navigable resource.`); });
    }
    return findings;
  }

  function renderLensOverlays() {
    lensLayer.replaceChildren();
    if (!settings.lensActive) return;
    const fragment = document.createDocumentFragment();
    lensFindings.forEach((item) => {
      const rect = item.element?.getBoundingClientRect?.() || item.rect;
      if (!rect || rect.bottom < 0 || rect.right < 0 || rect.top > innerHeight || rect.left > innerWidth) return;
      const box = document.createElement('button');
      box.type = 'button';
      box.dataset.lensOverlay = item.id;
      box.setAttribute('aria-label', `Inspect ${item.label}`);
      const color = LENS_LAYER_DEFS[item.layer]?.color || '#e77c1b';
      box.style.cssText = `position:fixed;left:${Math.max(0, rect.left)}px;top:${Math.max(0, rect.top)}px;width:${Math.max(8, Math.min(innerWidth - Math.max(0, rect.left), rect.width || 12))}px;height:${Math.max(8, Math.min(innerHeight - Math.max(0, rect.top), rect.height || 12))}px;border:2px solid ${color};background:${color}18;opacity:${Number(settings.lensOpacity || .82)};pointer-events:auto;cursor:crosshair;padding:0;margin:0;box-sizing:border-box;border-radius:3px;box-shadow:0 0 0 1px rgba(0,0,0,.3);`;
      if (settings.lensLabels) {
        const label = document.createElement('span');
        label.textContent = `${LENS_LAYER_DEFS[item.layer]?.label || item.layer}: ${truncate(item.label, 42)}`;
        label.style.cssText = `position:absolute;left:-2px;top:-20px;max-width:280px;padding:3px 6px;background:${color};color:white;font:700 10px/1.2 system-ui,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-radius:3px 3px 0 0;box-shadow:0 1px 3px rgba(0,0,0,.35);`;
        box.appendChild(label);
      }
      box.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); selectLensFinding(item.id); });
      fragment.appendChild(box);
    });
    lensLayer.appendChild(fragment);
  }

  function selectLensFinding(id) {
    selectedLensFindingId = id;
    settings.drawerOpen = true;
    settings.tab = 'lens';
    persistSettings();
    render();
  }

  function handleLensAction(action, id) {
    const item = lensFindings.find((finding) => finding.id === id);
    if (!item) return;
    if (action === 'locate') { setDrawer(false); item.element?.scrollIntoView({ behavior: 'smooth', block: 'center' }); flashTarget(item.element); }
    if (action === 'capture') captureLensFinding(item);
  }

  function captureLensFinding(item) {
    if (!confirmSensitiveCapture()) return;
    activeDraft = createCaptureDraft({ annotationType: 'element', title: item.label, selector: item.selector, selectorCandidates: buildSelectorCandidates(item.element), elementAnchor: buildElementAnchor(item.element), observation: item.observation, specimenType: item.layer === 'accessibility' ? 'Design pattern' : item.layer === 'broken' ? 'Error' : 'Interface', lensFinding: serializeLensFinding(item) });
    selectedSpecimenId = null;
    settings.drawerOpen = true;
    settings.tab = 'observe';
    persistSettings();
    render();
  }

  function serializeLensFinding(item) {
    const { element, ...safe } = item;
    return safe;
  }

  function buildHabitatSurvey() {
    const findings = settings.lensActive ? lensFindings : collectHabitatFindingsForSurvey();
    const externalDomains = [...new Set(findings.filter((item) => item.externalDomain).map((item) => item.externalDomain))].sort();
    const overlays = findings.filter((item) => item.layer === 'overlays');
    return {
      id: makeId(), capturedAt: new Date().toISOString(), url: location.href, title: document.title,
      interactiveCount: document.querySelectorAll('a[href],button,input,select,textarea,summary,[role="button"],[role="link"],[onclick],[tabindex]').length,
      overlayCount: overlays.length,
      viewportObstructionPercent: Math.min(100, overlays.reduce((sum, item) => sum + Number(item.viewportPercent || 0), 0)),
      missingAltCount: document.querySelectorAll('img:not([alt])').length,
      unlabelledControlCount: [...document.querySelectorAll('input:not([type="hidden"]),select,textarea,button,a[href]')].filter((element) => isElementVisible(element) && !accessibleName(element)).length,
      externalDomains,
      brokenCount: findings.filter((item) => item.layer === 'broken').length,
      hiddenCount: findings.filter((item) => item.layer === 'hidden').length,
      headingOutline: [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].slice(0, 80).map((heading) => ({ level: Number(heading.tagName.slice(1)), text: (heading.innerText || heading.textContent || '').trim().slice(0, 180) })),
      findings: findings.slice(0, 250).map(serializeLensFinding)
    };
  }

  function collectHabitatFindingsForSurvey() {
    const previous = settings.lensLayers;
    settings.lensLayers = { controls: true, overlays: true, accessibility: true, external: true, hidden: true, broken: true };
    const findings = collectHabitatFindings();
    settings.lensLayers = previous;
    return findings;
  }

  function saveHabitatSurvey() {
    const survey = buildHabitatSurvey();
    const page = ensurePageRecord();
    page.surveys = Array.isArray(page.surveys) ? page.surveys : [];
    page.surveys.push(survey);
    page.surveys = page.surveys.slice(-20);
    persistState();
    render();
    showToast('Page survey saved locally.');
  }

  function captureHabitatSurvey() {
    if (!confirmSensitiveCapture()) return;
    const survey = buildHabitatSurvey();
    activeDraft = createCaptureDraft({ annotationType: 'survey', title: `Habitat survey: ${document.title || location.hostname}`, observation: surveyObservation(survey), specimenType: 'Technical artifact', habitatSurvey: survey });
    selectedSpecimenId = null;
    settings.drawerOpen = true;
    settings.tab = 'observe';
    persistSettings();
    render();
  }

  function surveyObservation(survey) {
    const parts = [`The page contains ${survey.interactiveCount} interactive controls and ${survey.overlayCount} fixed or sticky regions.`, `Visible fixed regions occupy approximately ${survey.viewportObstructionPercent}% of the viewport when their areas are combined.`, `${survey.missingAltCount} images lack alt attributes and ${survey.unlabelledControlCount} visible controls have no detected accessible name.`, `${survey.externalDomains.length} external resource domains were observed.`];
    if (survey.brokenCount) parts.push(`${survey.brokenCount} broken or placeholder resources were detected.`);
    return parts.join(' ');
  }

  function isElementVisible(element) {
    if (!element?.isConnected) return false;
    const style = getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom >= 0 && rect.right >= 0 && rect.top <= innerHeight && rect.left <= innerWidth;
  }

  function implicitRole(element) {
    const tag = element?.tagName;
    if (tag === 'A' && element.hasAttribute('href')) return 'link';
    if (tag === 'BUTTON') return 'button';
    if (tag === 'SELECT') return 'combobox';
    if (tag === 'TEXTAREA') return 'textbox';
    if (tag === 'INPUT') return ({ button: 'button', submit: 'button', reset: 'button', checkbox: 'checkbox', radio: 'radio', range: 'slider' })[element.type] || 'textbox';
    if (tag === 'IMG') return 'img';
    if (/^H[1-6]$/.test(tag || '')) return 'heading';
    return '';
  }

  function accessibleName(element) {
    if (!element?.getAttribute) return '';
    const aria = element.getAttribute('aria-label')?.trim();
    if (aria) return aria;
    const labelledBy = element.getAttribute('aria-labelledby');
    if (labelledBy) {
      const text = labelledBy.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ').replace(/\s+/g, ' ').trim();
      if (text) return text;
    }
    if (element.id) {
      try { const label = document.querySelector(`label[for="${cssEscape(element.id)}"]`); if (label?.textContent?.trim()) return label.textContent.trim(); } catch {}
    }
    const parentLabel = element.closest?.('label');
    if (parentLabel?.textContent?.trim()) return parentLabel.textContent.replace(element.value || '', '').trim();
    const alt = element.getAttribute('alt')?.trim();
    if (alt) return alt;
    const title = element.getAttribute('title')?.trim();
    if (title) return title;
    const text = (element.innerText || element.textContent || element.value || '').replace(/\s+/g, ' ').trim();
    return text.slice(0, 160);
  }

  function resolveElementUrl(element) {
    return element?.href || element?.src || element?.currentSrc || element?.getAttribute?.('href') || element?.getAttribute?.('src') || '';
  }

  function detectSensitivePage() {
    const reasons = [];
    const urlAndTitle = `${location.href} ${document.title}`.toLowerCase();
    if (document.querySelector('input[type="password"]')) reasons.push('A password field is present.');
    if (/\b(account|signin|sign-in|login|checkout|billing|bank|wallet|medical|health|patient|inbox|mail|messages|admin)\b/.test(urlAndTitle)) reasons.push('This appears to be a private, account, financial, health, or messaging page.');
    if (document.querySelector('input[autocomplete="cc-number"], input[autocomplete="current-password"], input[autocomplete="one-time-code"]')) reasons.push('Sensitive account or payment fields were detected.');
    return [...new Set(reasons)];
  }

  function confirmSensitiveCapture() {
    if (!settings.sensitiveWarnings || sensitiveWarningAcceptedForUrl === location.href) return true;
    const reasons = detectSensitivePage();
    if (!reasons.length) return true;
    const accepted = confirm(`${APP_NAME} capture caution\n\n${reasons.join('\n')}\n\nContinue only if you have reviewed the page and intend to preserve this material locally.`);
    if (accepted) sensitiveWarningAcceptedForUrl = location.href;
    return accepted;
  }

  function startDraft(type) {
    selectedSpecimenId = null;
    activeDraft = createCaptureDraft({
      annotationType: type,
      title: type === 'page' ? `Page note: ${document.title || location.hostname}` : ''
    });
    settings.tab = 'observe';
    settings.drawerOpen = true;
    persistSettings();
    render();
    setTimeout(() => root.getElementById('ifg-title')?.focus(), 30);
  }
  function captureSelection() {
    const selection = window.getSelection();
    const text = selection?.toString().trim() || '';
    if (!selection || !selection.rangeCount || !text) {
      showToast('Select text on the page first.');
      return;
    }
    if (selection.anchorNode && root.contains(selection.anchorNode)) {
      showToast('Select text from the webpage, not the field guide.');
      return;
    }

    const range = selection.getRangeAt(0).cloneRange();
    const contextElement = getRangeContextElement(range);
    const fullContext = contextElement?.textContent || '';
    const startIndex = fullContext.indexOf(text);
    const prefix = startIndex >= 0 ? fullContext.slice(Math.max(0, startIndex - 45), startIndex) : '';
    const suffix = startIndex >= 0 ? fullContext.slice(startIndex + text.length, startIndex + text.length + 45) : '';

    activeDraft = createCaptureDraft({
      annotationType: 'highlight',
      title: `Text fragment: ${truncate(text.replace(/\s+/g, ' '), 58)}`,
      selectedText: text,
      selector: contextElement ? buildSelector(contextElement) : '',
      selectorCandidates: contextElement ? buildSelectorCandidates(contextElement) : [],
      quotePrefix: prefix,
      quoteSuffix: suffix,
      textAnchor: buildTextAnchor(range, text, contextElement, prefix, suffix),
      observation: `The page contains the selected text: “${truncate(text.replace(/\s+/g, ' '), 240)}”`,
      specimenType: 'Text fragment'
    });
    activeDraft._pendingRange = range;
    selectedSpecimenId = null;
    settings.drawerOpen = true;
    settings.tab = 'observe';
    persistSettings();
    render();
  }
  function saveDraftFromForm(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const now = new Date().toISOString();
    const existing = selectedSpecimenId ? state.specimens.find((item) => item.id === selectedSpecimenId) : null;
    const relatedSpecimenId = String(form.get('relatedSpecimenId') || '');
    const relationshipType = String(form.get('relationshipType') || RELATIONSHIP_TYPES[0]);
    const relationships = Array.isArray(activeDraft.relationships) ? [...activeDraft.relationships] : [];
    if (relatedSpecimenId && relatedSpecimenId !== existing?.id && !relationships.some((link) => link.targetId === relatedSpecimenId && link.type === relationshipType)) {
      relationships.push({ id: makeId(), targetId: relatedSpecimenId, type: relationshipType, createdAt: now });
    }

    const specimen = {
      ...activeDraft,
      id: existing?.id || makeId(),
      title: String(form.get('title') || '').trim() || 'Untitled specimen',
      observation: String(form.get('observation') || '').trim(),
      interpretation: String(form.get('interpretation') || '').trim(),
      fieldMark: String(form.get('fieldMark') || 'Eye · Observe again'),
      confidence: String(form.get('confidence') || activeDraft.confidence || 'Medium'),
      rarity: String(form.get('rarity') || activeDraft.rarity || 'Insufficient evidence'),
      revisitOn: String(form.get('revisitOn') || activeDraft.revisitOn || ''),
      habitat: String(form.get('habitat') || activeDraft.habitat || 'Unknown habitat'),
      condition: String(form.get('condition') || activeDraft.condition || 'Maintained'),
      behavior: String(form.get('behavior') || activeDraft.behavior || 'Unpredictable'),
      specimenType: String(form.get('specimenType') || activeDraft.specimenType || 'Unknown organism'),
      expeditionId: String(form.get('expeditionId') || ''),
      relationships,
      tags: form.has('tags') ? String(form.get('tags') || '').split(',').map((tag) => tag.trim()).filter(Boolean) : (activeDraft.tags || []),
      alternatives: form.has('alternatives') ? String(form.get('alternatives') || '').trim() : (activeDraft.alternatives || ''),
      questions: form.has('questions') ? String(form.get('questions') || '').trim() : (activeDraft.questions || ''),
      externalArchiveUrl: String(form.get('externalArchiveUrl') || '').trim(),
      preservationNotes: String(form.get('preservationNotes') || activeDraft.preservationNotes || '').trim(),
      evidence: Array.isArray(activeDraft.evidence) ? activeDraft.evidence : [],
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      url: existing?.url || location.href,
      canonicalUrl: existing?.canonicalUrl || getCanonicalUrl(),
      pageTitle: existing?.pageTitle || document.title,
      annotationStatus: activeDraft.annotationStatus || existing?.annotationStatus || { status: 'unchecked', confidence: 0, method: '', attemptedAt: '', restoredAt: '' },
      discoveryPath: existing?.discoveryPath || activeDraft.discoveryPath || document.referrer || '',
      discoveryTrailEntryId: existing?.discoveryTrailEntryId || activeDraft.discoveryTrailEntryId || '',
      parentSpecimenId: existing?.parentSpecimenId || activeDraft.parentSpecimenId || ''
    };
    delete specimen._pendingRange;

    if (existing) {
      const index = state.specimens.findIndex((item) => item.id === existing.id);
      state.specimens[index] = specimen;
    } else {
      state.specimens.push(specimen);
      if (activeDraft.annotationType === 'highlight' && activeDraft._pendingRange) {
        applyHighlightRange(activeDraft._pendingRange, specimen.id);
      }
      if (activeDraft.annotationType === 'element' && activeDraft.selector) {
        applyElementMark(specimen);
      }
    }

    const expedition = getExpedition(specimen.expeditionId);
    if (expedition) expedition.updatedAt = now;
    const page = ensurePageRecord(specimen.url);
    page.lastSeenAt = now;
    if (!page.snapshots.length && normalizeUrl(specimen.url) === normalizeUrl(location.href)) recordPageCheckpoint(false);
    else persistState();
    selectedSpecimenId = null;
    activeDraft = createCaptureDraft();
    settings.tab = 'page';
    persistSettings();
    render();
    showToast(existing ? 'Specimen updated.' : expedition ? `Specimen collected into ${expedition.name}.` : 'Specimen collected.');
  }
  function resetDraft() {
    selectedSpecimenId = null;
    activeDraft = createCaptureDraft();
    render();
  }
  function handleCardAction(action, id) {
    if (action === 'open') openSpecimen(id);
    if (action === 'locate') locateSpecimen(id);
    if (action === 'visit') visitSpecimen(id);
    if (action === 'evidence') exportSpecimenEvidence(id);
    if (action === 'delete') deleteSpecimen(id);
  }

  function openSpecimen(id) {
    const item = state.specimens.find((specimen) => specimen.id === id);
    if (!item) return;
    selectedSpecimenId = id;
    activeDraft = createDraft(item);
    settings.tab = 'observe';
    settings.drawerOpen = true;
    persistSettings();
    render();
  }
  function locateSpecimen(id) {
    const node = document.querySelector(`[${MARK_ATTR}="${cssEscape(id)}"]`);
    if (!node) {
      recordAnnotationStatus(id, 'orphaned', 0, 'Visible page mark not found');
      showToast('The original mark could not be located. Open the specimen to reattach it.');
      return;
    }
    setDrawer(false);
    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    flashTarget(node);
  }


  function visitSpecimen(id) {
    const item = state.specimens.find((specimen) => specimen.id === id);
    if (!item?.url) return;
    const target=safeExternalUrl(item.url);
    if (!target) { showToast('That source URL is not a safe HTTP or HTTPS address.'); return; }
    window.open(target, '_blank', 'noopener,noreferrer');
  }

  function deleteSpecimen(id) {
    const item = state.specimens.find((specimen) => specimen.id === id);
    if (!item) return;
    if (!confirm(`Delete “${item.title}”? You can undo this for 20 seconds.`)) return;
    prepareUndo(1);
    state.specimens = state.specimens.filter((specimen) => specimen.id !== id).map((specimen) => ({
      ...specimen,
      parentSpecimenId: specimen.parentSpecimenId === id ? '' : specimen.parentSpecimenId,
      relationships: (specimen.relationships || []).filter((link) => link.targetId !== id)
    }));
    removePageMark(id);
    persistState();
    if (selectedSpecimenId === id) resetDraft();
    render();
    showToast('Specimen deleted.');
  }
  async function clearArchive() {
    if (!state.specimens.length && !state.expeditions.length && !Object.keys(state.pages || {}).length) return;
    if (!confirm('Clear the entire INTERNET FIELD GUIDE archive from this browser? Export a backup first if it matters.')) return;
    await createRestorePoint('Automatic backup before clearing archive');
    state = { schemaVersion: SCHEMA_VERSION, archiveMeta: normalizeArchiveMeta(), specimens: [], pages: {}, expeditions: [], trailEntries: [], customTaxonomy: emptyCustomTaxonomy() };
    settings.activeExpeditionId = '';
    selectedExpeditionId = null;
    document.querySelectorAll(`[${MARK_ATTR}]`).forEach((node) => {
      if (node.classList.contains(HIGHLIGHT_CLASS)) unwrap(node);
      else {
        node.classList.remove(ELEMENT_CLASS);
        node.removeAttribute(MARK_ATTR);
      }
    });
    persistState();
    persistSettings();
    render();
    showToast('Archive cleared.');
  }
  function saveExpeditionFromForm(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const now = new Date().toISOString();
    const existing = selectedExpeditionId ? getExpedition(selectedExpeditionId) : null;
    const expedition = normalizeExpedition({
      ...existing,
      id: existing?.id || makeId(),
      name: String(form.get('name') || '').trim() || 'Untitled expedition',
      question: String(form.get('question') || '').trim(),
      notes: String(form.get('notes') || '').trim(),
      conclusion: String(form.get('conclusion') || existing?.conclusion || '').trim(),
      tags: String(form.get('tags') || '').split(',').map((tag) => tag.trim()).filter(Boolean),
      status: existing?.status || 'active',
      startedAt: existing?.startedAt || now,
      updatedAt: now
    });
    if (existing) state.expeditions[state.expeditions.findIndex((item) => item.id === existing.id)] = expedition;
    else state.expeditions.push(expedition);
    if (!existing || expedition.status === 'active') {
      state.expeditions.forEach((item) => { if (item.id !== expedition.id && item.status === 'active') item.status = 'paused'; });
      settings.activeExpeditionId = expedition.id;
      expedition.status = 'active';
    }
    selectedExpeditionId = null;
    persistState();
    persistSettings();
    render();
    showToast(existing ? 'Expedition updated.' : 'Expedition created and activated.');
  }

  function handleExpeditionAction(action, id) {
    const expedition = getExpedition(id);
    if (!expedition) return;
    const now = new Date().toISOString();
    if (action === 'activate') {
      state.expeditions.forEach((item) => { if (item.status === 'active') item.status = 'paused'; });
      expedition.status = 'active';
      expedition.completedAt = '';
      expedition.updatedAt = now;
      settings.activeExpeditionId = id;
      persistState(); persistSettings(); render(); showToast(`${expedition.name} is now active.`);
    } else if (action === 'pause') {
      expedition.status = 'paused';
      expedition.updatedAt = now;
      if (settings.activeExpeditionId === id) settings.activeExpeditionId = '';
      persistState(); persistSettings(); render(); showToast('Expedition paused.');
    } else if (action === 'complete') {
      expedition.status = 'complete';
      expedition.completedAt = now;
      expedition.updatedAt = now;
      if (settings.activeExpeditionId === id) settings.activeExpeditionId = '';
      persistState(); persistSettings(); render(); showToast('Expedition completed.');
    } else if (action === 'reopen') {
      expedition.status = 'paused';
      expedition.completedAt = '';
      expedition.updatedAt = now;
      persistState(); render(); showToast('Expedition reopened.');
    } else if (action === 'edit') {
      selectedExpeditionId = id;
      render();
      setTimeout(() => root.getElementById('ifg-expeditionName')?.focus(), 30);
    } else if (action === 'markdown') {
      exportExpeditionMarkdown(id);
    } else if (action === 'html') {
      exportExpeditionHtml(id);
    } else if (action === 'delete') {
      if (!confirm(`Delete expedition “${expedition.name}”? Its specimens will remain in the archive without an expedition.`)) return;
      state.expeditions = state.expeditions.filter((item) => item.id !== id);
      state.specimens = state.specimens.map((item) => item.expeditionId === id ? { ...item, expeditionId: '' } : item);
      if (settings.activeExpeditionId === id) settings.activeExpeditionId = '';
      if (selectedExpeditionId === id) selectedExpeditionId = null;
      persistState(); persistSettings(); render(); showToast('Expedition deleted; specimens preserved.');
    }
  }

  function relatedSpecimensFor(id) {
    if (!id) return [];
    const source = state.specimens.find((item) => item.id === id);
    const outgoing = (source?.relationships || []).map((link) => ({ ...link, direction: 'outgoing', item: state.specimens.find((item) => item.id === link.targetId) })).filter((link) => link.item);
    const incoming = state.specimens.flatMap((item) => (item.relationships || []).filter((link) => link.targetId === id).map((link) => ({ ...link, direction: 'incoming', item })));
    const parent = source?.parentSpecimenId ? state.specimens.find((item) => item.id === source.parentSpecimenId) : null;
    if (parent && !incoming.some((link) => link.item.id === parent.id)) incoming.unshift({ id: `parent-${parent.id}`, type: 'Discovered from', direction: 'incoming', item: parent });
    return [...outgoing, ...incoming];
  }

  function exportExpeditionMarkdown(id) {
    const expedition = getExpedition(id);
    if (!expedition) return;
    const specimens = expeditionSpecimens(id);
    const lines = [
      `# ${expedition.name}`,
      '',
      `**Research question:** ${expedition.question || 'Not recorded'}`,
      '',
      `**Status:** ${capitalize(expedition.status)}  `,
      `**Started:** ${formatDateTime(expedition.startedAt)}  `,
      `**Specimens:** ${specimens.length} across ${new Set(specimens.map((item) => safeHostname(item.url))).size} domains`,
      '',
      expedition.notes ? `## Method and working notes\n\n${expedition.notes}\n` : '',
      '## Discovery trail',
      ''
    ];
    specimens.forEach((item, index) => {
      lines.push(`${index + 1}. **${item.title || 'Untitled specimen'}** — ${safeHostname(item.url)}  `, `   ${item.url}`, item.observation ? `   ${item.observation.replace(/\n/g, ' ')}` : '');
    });
    lines.push('', '## Specimens', '');
    specimens.forEach((item, index) => {
      lines.push(`### ${String(index + 1).padStart(2, '0')} · ${item.title || 'Untitled specimen'}`, '', `- Observed: ${formatDateTime(item.createdAt)}`, `- URL: ${item.url}`, `- Type: ${item.specimenType}`, `- Confidence: ${item.confidence}`, `- Tags: ${(item.tags || []).join(', ') || 'None'}`, '', '**Observation**', '', item.observation || '_No observation recorded._', '');
      if (item.interpretation) lines.push('**Interpretation**', '', item.interpretation, '');
      if (item.questions) lines.push('**Questions raised**', '', item.questions, '');
    });
    lines.push('## Findings', '', expedition.conclusion || '_No conclusion recorded yet._', '', '## Open questions', '');
    const questions = specimens.filter((item) => item.questions).map((item) => `- **${item.title}:** ${item.questions}`);
    lines.push(...(questions.length ? questions : ['_No open questions recorded._']));
    downloadText(`internet-field-guide-expedition-${slugify(expedition.name)}-${dateStamp()}.md`, lines.filter((line) => line !== '').join('\n\n').replace(/\n\n\n+/g, '\n\n'), 'text/markdown');
    showToast('Expedition report exported.');
  }

  function exportExpeditionHtml(id) {
    const expedition = getExpedition(id);
    if (!expedition) return;
    const specimens = expeditionSpecimens(id);
    const cards = specimens.map((item, index) => `<article><div class="number">${String(index + 1).padStart(2, '0')}</div><h2>${escapeHtml(item.title || 'Untitled specimen')}</h2><a href="${escapeAttr(safeExternalUrl(item.url) || '#')}">${escapeHtml(item.url)}</a><div class="meta">${escapeHtml(item.specimenType)} · ${escapeHtml(item.confidence)} confidence · ${escapeHtml(formatDate(item.createdAt))}</div><h3>Observation</h3><p>${escapeHtml(item.observation || 'No observation recorded.')}</p>${item.interpretation ? `<h3>Interpretation</h3><p>${escapeHtml(item.interpretation)}</p>` : ''}${item.questions ? `<h3>Questions raised</h3><p>${escapeHtml(item.questions)}</p>` : ''}</article>`).join('');
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(expedition.name)}</title><style>:root{color-scheme:light dark;--bg:#ebe7dc;--paper:#fffaf0;--ink:#20231f;--muted:#6c7067;--line:#c6bdab;--accent:#e77c1b}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,sans-serif}header,main,footer{max-width:980px;margin:auto;padding:32px clamp(20px,5vw,64px)}header{padding-top:64px}h1{margin:.1em 0;font:700 clamp(38px,7vw,76px)/.95 Georgia,serif}.question{font-size:20px;max-width:760px}.summary{display:flex;flex-wrap:wrap;gap:10px;color:var(--muted)}.trail{display:flex;overflow:auto;gap:8px;padding:20px 0}.trail span{min-width:160px;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--paper);font-size:12px}article{position:relative;margin:18px 0;padding:24px 24px 24px 62px;border:1px solid var(--line);border-radius:14px;background:var(--paper)}.number{position:absolute;left:18px;top:26px;color:var(--accent);font-weight:800}article h2{margin:0;font-family:Georgia,serif}article a{font-size:12px;color:var(--muted);overflow-wrap:anywhere}.meta{margin-top:8px;color:var(--muted);font-size:12px}h3{margin:20px 0 4px;font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:var(--accent)}p{white-space:pre-wrap}@media(prefers-color-scheme:dark){:root{--bg:#171a18;--paper:#222721;--ink:#f3eee2;--muted:#a8aa9f;--line:#464b43;--accent:#ff982f}}</style></head><body><header><small>INTERNET FIELD GUIDE · EXPEDITION REPORT</small><h1>${escapeHtml(expedition.name)}</h1><p class="question">${escapeHtml(expedition.question || 'No research question recorded.')}</p><div class="summary"><span>${escapeHtml(capitalize(expedition.status))}</span><span>${specimens.length} specimens</span><span>${new Set(specimens.map((item) => safeHostname(item.url))).size} domains</span><span>Started ${escapeHtml(formatDate(expedition.startedAt))}</span></div>${expedition.notes ? `<h3>Working notes</h3><p>${escapeHtml(expedition.notes)}</p>` : ''}<div class="trail">${specimens.map((item, index) => `<span>${index ? '→ ' : '○ '}${escapeHtml(truncate(item.title, 48))}<br><small>${escapeHtml(safeHostname(item.url))}</small></span>`).join('')}</div></header><main>${cards || '<p>No specimens have been collected for this expedition.</p>'}<section><h2>Findings</h2><p>${escapeHtml(expedition.conclusion || 'No conclusion recorded yet.')}</p></section></main><footer>Exported ${escapeHtml(formatDateTime(new Date().toISOString()))} from ${APP_NAME} v${VERSION}.</footer></body></html>`;
    downloadText(`internet-field-guide-expedition-${slugify(expedition.name)}-${dateStamp()}.html`, html, 'text/html');
    showToast('Expedition HTML exported.');
  }

  function applyHighlightRange(range, id) {
    try {
      const wrapper = document.createElement('mark');
      wrapper.className = HIGHLIGHT_CLASS;
      wrapper.setAttribute(MARK_ATTR, id);
      const fragment = range.extractContents();
      wrapper.appendChild(fragment);
      range.insertNode(wrapper);
      window.getSelection()?.removeAllRanges();
    } catch (error) {
      console.warn(`${APP_NAME}: highlight could not be applied`, error);
      showToast('The note was saved, but this page blocked the visible highlight.');
    }
  }

  function applyElementMark(item) {
    const match = resolveElementAnchor(item);
    if (!match?.element || host.contains(match.element)) {
      recordAnnotationStatus(item.id, 'orphaned', 0, 'No matching element');
      return false;
    }
    match.element.classList.add(ELEMENT_CLASS);
    match.element.setAttribute(MARK_ATTR, item.id);
    recordAnnotationStatus(item.id, 'restored', match.confidence, match.method);
    return true;
  }

  function restoreAnnotations() {
    if (!document.body) return;
    const items = currentPageSpecimens();
    for (const item of items) {
      if (document.querySelector(`[${MARK_ATTR}="${cssEscape(item.id)}"]`)) {
        recordAnnotationStatus(item.id, 'restored', Math.max(.9, item.annotationStatus?.confidence || 0), item.annotationStatus?.method || 'Existing page mark');
        continue;
      }
      if (item.annotationType === 'element') applyElementMark(item);
      if (item.annotationType === 'highlight') restoreHighlight(item);
    }
  }

  function restoreHighlight(item) {
    if (!item.selectedText) return false;
    const match = findDurableTextRange(item);
    if (!match?.range) {
      recordAnnotationStatus(item.id, 'orphaned', 0, 'Quote and context not found');
      return false;
    }
    applyHighlightRange(match.range, item.id);
    recordAnnotationStatus(item.id, 'restored', match.confidence, match.method);
    return true;
  }

  function buildTextAnchor(range, text, contextElement, prefix = '', suffix = '') {
    return {
      exact: text,
      normalized: normalizeAnchorText(text),
      prefix,
      suffix,
      prefixNormalized: normalizeAnchorText(prefix),
      suffixNormalized: normalizeAnchorText(suffix),
      selectorCandidates: contextElement ? buildSelectorCandidates(contextElement) : [],
      contextText: (contextElement?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 1400),
      capturedAt: new Date().toISOString()
    };
  }

  function buildSelectorCandidates(element) {
    if (!element?.tagName) return [];
    const values = [];
    const push = (value) => { if (value && !values.includes(value)) values.push(value); };
    if (element.id) push(`#${cssEscape(element.id)}`);
    for (const attr of ['data-testid','data-test','data-qa','name']) {
      const value = element.getAttribute(attr);
      if (value && value.length < 100) push(`${element.tagName.toLowerCase()}[${attr}="${cssEscape(value)}"]`);
    }
    const role = element.getAttribute('role');
    const aria = element.getAttribute('aria-label');
    if (role && aria) push(`[role="${cssEscape(role)}"][aria-label="${cssEscape(aria)}"]`);
    if (aria) push(`${element.tagName.toLowerCase()}[aria-label="${cssEscape(aria)}"]`);
    push(buildSelector(element));
    const parent = element.parentElement;
    if (parent && parent !== document.body) {
      const parentSelector = buildSelector(parent);
      const siblings = [...parent.children].filter((child) => child.tagName === element.tagName);
      const index = siblings.indexOf(element) + 1;
      if (parentSelector && index > 0) push(`${parentSelector} > ${element.tagName.toLowerCase()}:nth-of-type(${index})`);
    }
    return values.slice(0, 8);
  }

  function buildElementAnchor(element) {
    if (!element?.tagName) return null;
    const rect = element.getBoundingClientRect();
    return {
      tag: element.tagName.toLowerCase(),
      id: element.id || '',
      classes: [...element.classList].filter((name) => !name.startsWith('ifg-')).slice(0, 8),
      role: element.getAttribute('role') || implicitRole(element),
      accessibleName: accessibleName(element),
      text: (element.innerText || element.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 500),
      attributes: Object.fromEntries(['name','type','href','src','title','aria-label','data-testid','data-test','data-qa'].map((name) => [name, element.getAttribute(name) || '']).filter(([,value]) => value)),
      parentText: (element.parentElement?.innerText || element.parentElement?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 500),
      rect: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
      capturedAt: new Date().toISOString()
    };
  }

  function resolveElementAnchor(item) {
    const anchor = item.elementAnchor || null;
    const selectors = [...new Set([...(item.selectorCandidates || []), item.selector].filter(Boolean))];
    const candidates = [];
    for (const selector of selectors) {
      try { document.querySelectorAll(selector).forEach((element) => candidates.push({ element, selector })); } catch {}
    }
    if (anchor) {
      const broad = anchor.id ? [] : [...document.querySelectorAll(anchor.tag || '*')].slice(0, 1200);
      broad.forEach((element) => candidates.push({ element, selector: 'anchor search' }));
    }
    let best = null;
    const unique = new Set();
    for (const candidate of candidates) {
      const element = candidate.element;
      if (!element || unique.has(element) || host.contains(element) || lensLayer.contains(element)) continue;
      unique.add(element);
      const score = scoreElementAnchor(anchor, element, selectors.includes(candidate.selector));
      if (!best || score > best.score) best = { element, score, method: candidate.selector === 'anchor search' ? 'Semantic anchor search' : `Selector: ${candidate.selector}` };
    }
    if (!best) return null;
    const confidence = Math.max(0, Math.min(1, best.score / 120));
    if (confidence < .34) return null;
    return { element: best.element, confidence, method: best.method };
  }

  function scoreElementAnchor(anchor, element, selectorMatched = false) {
    if (!anchor) return selectorMatched ? 105 : 0;
    let score = selectorMatched ? 35 : 0;
    if (anchor.tag === element.tagName.toLowerCase()) score += 12;
    if (anchor.id && anchor.id === element.id) score += 70;
    const role = element.getAttribute('role') || implicitRole(element);
    if (anchor.role && anchor.role === role) score += 18;
    const name = accessibleName(element);
    if (anchor.accessibleName && name) score += 30 * textSimilarity(anchor.accessibleName, name);
    const text = (element.innerText || element.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 500);
    if (anchor.text && text) score += 28 * textSimilarity(anchor.text, text);
    const classes = new Set([...element.classList]);
    if (anchor.classes?.length) score += 15 * (anchor.classes.filter((value) => classes.has(value)).length / anchor.classes.length);
    for (const [nameAttr, value] of Object.entries(anchor.attributes || {})) if (element.getAttribute(nameAttr) === value) score += 8;
    const parentText = (element.parentElement?.innerText || element.parentElement?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 500);
    if (anchor.parentText && parentText) score += 10 * textSimilarity(anchor.parentText, parentText);
    return score;
  }

  function findDurableTextRange(item) {
    const anchor = item.textAnchor || { exact: item.selectedText, prefix: item.quotePrefix || '', suffix: item.quoteSuffix || '', normalized: normalizeAnchorText(item.selectedText) };
    const contexts = [];
    for (const selector of [...new Set([...(anchor.selectorCandidates || []), ...(item.selectorCandidates || []), item.selector].filter(Boolean))]) {
      try { document.querySelectorAll(selector).forEach((element) => contexts.push({ element, method: `Context selector: ${selector}` })); } catch {}
    }
    contexts.push({ element: document.body, method: 'Whole-page quote search' });
    const seen = new Set();
    for (const context of contexts) {
      if (!context.element || seen.has(context.element)) continue;
      seen.add(context.element);
      const exact = findTextRange(context.element, anchor.exact || item.selectedText, anchor.prefix || '', anchor.suffix || '');
      if (exact) return { range: exact, confidence: context.element === document.body ? .86 : .98, method: `${context.method} · exact quote` };
      const normalized = findNormalizedTextRange(context.element, anchor);
      if (normalized) return { ...normalized, method: `${context.method} · ${normalized.method}` };
    }
    return null;
  }

  function findNormalizedTextRange(context, anchor) {
    const index = buildTextIndex(context);
    if (!index.normalized) return null;
    const quote = anchor.normalized || normalizeAnchorText(anchor.exact || '');
    let start = quote ? index.normalized.indexOf(quote) : -1;
    let end = start >= 0 ? start + quote.length : -1;
    let confidence = .9;
    let method = 'normalized quote';
    if (start < 0) {
      const prefix = anchor.prefixNormalized || normalizeAnchorText(anchor.prefix || '');
      const suffix = anchor.suffixNormalized || normalizeAnchorText(anchor.suffix || '');
      const p = prefix ? index.normalized.indexOf(prefix.slice(-Math.min(36, prefix.length))) : -1;
      const searchStart = p >= 0 ? p + Math.min(36, prefix.length) : 0;
      const s = suffix ? index.normalized.indexOf(suffix.slice(0, Math.min(36, suffix.length)), searchStart) : -1;
      if (p >= 0 && s > searchStart && s - searchStart < Math.max(quote.length * 2.5, 500)) { start = searchStart; end = s; confidence = .76; method = 'prefix and suffix context'; }
    }
    if (start < 0 && quote) {
      const words = quote.split(' ').filter(Boolean);
      const first = words.slice(0, Math.min(6, words.length)).join(' ');
      const last = words.slice(-Math.min(6, words.length)).join(' ');
      const p = first ? index.normalized.indexOf(first) : -1;
      const s = last ? index.normalized.indexOf(last, p >= 0 ? p + first.length : 0) : -1;
      if (p >= 0 && s >= p && s + last.length - p < Math.max(quote.length * 2, 650)) { start = p; end = s + last.length; confidence = .68; method = 'partial quote anchors'; }
    }
    if (start < 0 || end <= start) return null;
    const range = rangeFromTextIndex(index, start, end);
    return range ? { range, confidence, method } : null;
  }

  function buildTextIndex(context) {
    const walker = document.createTreeWalker(context, NodeFilter.SHOW_TEXT, { acceptNode(node) { const parent=node.parentElement; if (!node.nodeValue?.trim() || !parent || host.contains(parent) || lensLayer.contains(parent) || ['SCRIPT','STYLE','NOSCRIPT','TEXTAREA','INPUT'].includes(parent.tagName) || parent.closest(`[${MARK_ATTR}]`)) return NodeFilter.FILTER_REJECT; return NodeFilter.FILTER_ACCEPT; } });
    const entries=[]; let raw=''; let node;
    while ((node=walker.nextNode())) { entries.push({node,start:raw.length,end:raw.length+node.nodeValue.length}); raw+=node.nodeValue; }
    let normalized=''; const map=[]; let inSpace=false;
    for (let i=0;i<raw.length;i+=1) { const char=raw[i]; if (/\s/.test(char)) { if (!inSpace && normalized) { normalized+=' '; map.push(i); } inSpace=true; } else { normalized+=char.toLowerCase(); map.push(i); inSpace=false; } }
    return { raw, normalized: normalized.trim(), map, entries };
  }

  function rangeFromTextIndex(index, normalizedStart, normalizedEnd) {
    const rawStart=index.map[normalizedStart]; const rawEnd=(index.map[Math.max(normalizedStart, normalizedEnd-1)] ?? rawStart)+1;
    if (rawStart == null || rawEnd == null) return null;
    const startRef=index.entries.find((entry)=>rawStart>=entry.start && rawStart<=entry.end); const endRef=index.entries.find((entry)=>rawEnd>=entry.start && rawEnd<=entry.end) || index.entries.at(-1);
    if (!startRef || !endRef) return null;
    const range=document.createRange(); range.setStart(startRef.node,Math.max(0,rawStart-startRef.start)); range.setEnd(endRef.node,Math.min(endRef.node.nodeValue.length,rawEnd-endRef.start)); return range;
  }

  function normalizeAnchorText(value) { return String(value || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
  function textSimilarity(a,b) { const left=normalizeAnchorText(a), right=normalizeAnchorText(b); if (!left && !right) return 1; if (!left || !right) return 0; if (left===right) return 1; const A=new Set(left.split(/\W+/).filter(Boolean)), B=new Set(right.split(/\W+/).filter(Boolean)); let hit=0; A.forEach((word)=>B.has(word)&&hit++); return hit/Math.max(A.size,B.size,1); }

  function recordAnnotationStatus(id, status, confidence, method) {
    const item=state.specimens.find((specimen)=>specimen.id===id); if (!item) return;
    const now=new Date().toISOString(); const previous=item.annotationStatus || {};
    const rounded=Math.round(Number(confidence || 0)*1000)/1000;
    if (previous.status===status && previous.confidence===rounded && previous.method===method && Date.now()-new Date(previous.attemptedAt || 0).getTime()<30000) return;
    item.annotationStatus={ status, confidence: rounded, method, attemptedAt: now, restoredAt: status==='restored' ? now : (previous.restoredAt || '') };
    clearTimeout(annotationStatusSaveTimer); annotationStatusSaveTimer=setTimeout(saveStateSilently,120);
  }

  function saveStateSilently() {
    state.schemaVersion=SCHEMA_VERSION;
    if (typeof GM_setValue==='function') GM_setValue(STORAGE_KEY,state); else localStorage.setItem(STORAGE_KEY,JSON.stringify(state));
  }

  function beginAnnotationRepair(type) {
    if (!selectedSpecimenId) return;
    if (type==='highlight') { completeHighlightRepair(selectedSpecimenId); return; }
    repairMode={type:'element',id:selectedSpecimenId}; document.documentElement.classList.add('ifg-mark-element-mode'); setDrawer(false); showToast('Click the replacement page element. Press Esc to cancel.',4200);
  }

  function completeHighlightRepair(id) {
    const selection=window.getSelection(); const text=selection?.toString().trim() || '';
    if (!selection || !selection.rangeCount || !text || (selection.anchorNode && root.contains(selection.anchorNode))) { showToast('Select the replacement text on the webpage first.'); return; }
    const item=state.specimens.find((specimen)=>specimen.id===id); if (!item) return;
    const range=selection.getRangeAt(0).cloneRange(); const context=getRangeContextElement(range); const full=context?.textContent || ''; const at=full.indexOf(text); const prefix=at>=0?full.slice(Math.max(0,at-60),at):''; const suffix=at>=0?full.slice(at+text.length,at+text.length+60):'';
    removePageMark(id); item.selectedText=text; item.selector=context?buildSelector(context):''; item.selectorCandidates=context?buildSelectorCandidates(context):[]; item.quotePrefix=prefix; item.quoteSuffix=suffix; item.textAnchor=buildTextAnchor(range,text,context,prefix,suffix); item.updatedAt=new Date().toISOString(); item.annotationStatus={status:'restored',confidence:1,method:'Manual text reattachment',attemptedAt:item.updatedAt,restoredAt:item.updatedAt}; applyHighlightRange(range,id); persistState(); activeDraft=createDraft(item); render(); showToast('Text annotation reattached.');
  }

  function completeElementRepair(id,target) {
    const item=state.specimens.find((specimen)=>specimen.id===id); if (!item) return;
    repairMode=null; document.documentElement.classList.remove('ifg-mark-element-mode'); removePageMark(id); item.selector=buildSelector(target); item.selectorCandidates=buildSelectorCandidates(target); item.elementAnchor=buildElementAnchor(target); item.updatedAt=new Date().toISOString(); item.annotationStatus={status:'restored',confidence:1,method:'Manual element reattachment',attemptedAt:item.updatedAt,restoredAt:item.updatedAt}; applyElementMark(item); persistState(); selectedSpecimenId=id; activeDraft=createDraft(item); settings.drawerOpen=true; settings.tab='observe'; persistSettings(); render(); flashTarget(target); showToast('Element annotation reattached.');
  }

  function findTextRange(context, quote, prefix = '', suffix = '') {
    const walker = document.createTreeWalker(context, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue?.trim()) return NodeFilter.FILTER_REJECT;
        const parent = node.parentElement;
        if (!parent || host.contains(parent) || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT'].includes(parent.tagName)) return NodeFilter.FILTER_REJECT;
        if (parent.closest(`[${MARK_ATTR}]`)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    const nodes = [];
    let text = '';
    let node;
    while ((node = walker.nextNode())) {
      nodes.push({ node, start: text.length, end: text.length + node.nodeValue.length });
      text += node.nodeValue;
    }

    let index = -1;
    let searchFrom = 0;
    while ((index = text.indexOf(quote, searchFrom)) !== -1) {
      const prefixMatches = !prefix || text.slice(Math.max(0, index - prefix.length), index).endsWith(prefix);
      const suffixMatches = !suffix || text.slice(index + quote.length, index + quote.length + suffix.length).startsWith(suffix);
      if (prefixMatches && suffixMatches) break;
      searchFrom = index + 1;
    }
    if (index < 0) index = text.indexOf(quote);
    if (index < 0) return null;

    const endIndex = index + quote.length;
    const startRef = nodes.find((entry) => index >= entry.start && index <= entry.end);
    const endRef = nodes.find((entry) => endIndex >= entry.start && endIndex <= entry.end);
    if (!startRef || !endRef) return null;

    const range = document.createRange();
    range.setStart(startRef.node, Math.max(0, index - startRef.start));
    range.setEnd(endRef.node, Math.min(endRef.node.nodeValue.length, endIndex - endRef.start));
    return range;
  }

  function removePageMark(id) {
    document.querySelectorAll(`[${MARK_ATTR}="${cssEscape(id)}"]`).forEach((node) => {
      if (node.classList.contains(HIGHLIGHT_CLASS)) unwrap(node);
      else {
        node.classList.remove(ELEMENT_CLASS);
        node.removeAttribute(MARK_ATTR);
      }
    });
  }

  function unwrap(node) {
    const parent = node.parentNode;
    if (!parent) return;
    while (node.firstChild) parent.insertBefore(node.firstChild, node);
    parent.removeChild(node);
    parent.normalize();
  }

  function observePageChanges() {
    const observer = new MutationObserver(() => {
      clearTimeout(restoreTimer);
      restoreTimer = setTimeout(restoreAnnotations, 900);
    });
    observer.observe(document.documentElement, { subtree: true, childList: true });
  }

  function observeSpaNavigation() {
    const check = () => {
      if (location.href === currentUrl) return;
      currentUrl = location.href;
      selectedSpecimenId = null;
      activeDraft = createCaptureDraft();
      recordTrailVisit();
      setTimeout(() => {
        restoreAnnotations();
        if (settings.lensActive) scanHabitat(false);
        render();
      }, 400);
    };
    const push = history.pushState;
    const replace = history.replaceState;
    history.pushState = function (...args) { const value = push.apply(this, args); setTimeout(check, 0); return value; };
    history.replaceState = function (...args) { const value = replace.apply(this, args); setTimeout(check, 0); return value; };
    addEventListener('popstate', check);
    setInterval(check, 1500);
  }
  function filterArchive() {
    const query = (root.getElementById('ifg-archive-search')?.value || '').toLowerCase().trim();
    const type = root.getElementById('ifg-type-filter')?.value || '';
    const confidence = root.getElementById('ifg-confidence-filter')?.value || '';
    const revisit = root.getElementById('ifg-revisit-filter')?.value || '';
    const expedition = root.getElementById('ifg-expedition-filter')?.value || '';
    root.querySelectorAll('.ifg-specimen-card').forEach((card) => {
      const id = card.dataset.cardId;
      const item = state.specimens.find((specimen) => specimen.id === id);
      const matchesQuery = !query || (card.dataset.search || '').includes(query);
      const matchesType = !type || item?.specimenType === type;
      const matchesConfidence = !confidence || item?.confidence === confidence;
      const matchesRevisit = !revisit || card.dataset.revisit === revisit;
      const matchesExpedition = !expedition || card.dataset.expedition === expedition;
      card.hidden = !(matchesQuery && matchesType && matchesConfidence && matchesRevisit && matchesExpedition);
    });
  }
  function exportSpecimenEvidence(id) {
    const specimen=state.specimens.find((item)=>item.id===id); if (!specimen) return;
    const payload={format:'internet-field-guide-specimen-evidence',version:1,exportedAt:new Date().toISOString(),specimen:{id:specimen.id,title:specimen.title,url:specimen.url,createdAt:specimen.createdAt,updatedAt:specimen.updatedAt,externalArchiveUrl:specimen.externalArchiveUrl || ''},evidence:(specimen.evidence||[]).map((item)=>({...evidenceIndexEntry(item),dataUrl:item.dataUrl||undefined,content:item.content||undefined}))};
    downloadText(`ifg-evidence-${slugify(specimen.title)||specimen.id}-${dateStamp()}.json`,JSON.stringify(payload,null,2),'application/json');
    showToast('Specimen evidence package exported.');
  }

  function exportEvidenceArchive() {
    const payload={format:'internet-field-guide-evidence-index',version:1,exportedAt:new Date().toISOString(),specimens:state.specimens.filter((item)=>item.evidence?.length || item.externalArchiveUrl).map((item)=>({id:item.id,title:item.title,url:item.url,externalArchiveUrl:item.externalArchiveUrl || '',evidence:(item.evidence||[]).map(evidenceIndexEntry)}))};
    downloadText(`internet-field-guide-evidence-index-${dateStamp()}.json`,JSON.stringify(payload,null,2),'application/json');
    showToast('Evidence index exported without embedded payloads.');
  }

  async function repairArchive() {
    await createRestorePoint('Automatic backup before repair');
    const validExpeditions=new Set(state.expeditions.map((item)=>item.id)); const validIds=new Set(state.specimens.map((item)=>item.id));
    state.specimens=state.specimens.map((item)=>normalizeSpecimen({...item,expeditionId:item.expeditionId&&validExpeditions.has(item.expeditionId)?item.expeditionId:'',relationships:(item.relationships||[]).filter((link)=>validIds.has(link.targetId)&&link.targetId!==item.id),evidence:(item.evidence||[]).filter((evidence)=>evidence.dataUrl||evidence.content)}));
    state.pages=normalizePages(state.pages);state.customTaxonomy=normalizeCustomTaxonomy(state.customTaxonomy);state.archiveMeta=normalizeArchiveMeta(state.archiveMeta);persistState();lastValidationReport=null;render();showToast('Archive normalized and broken references removed.');
  }

  function collectArchiveIssues() {
    const issues=[]; const ids=new Set(); const expeditionIds=new Set(state.expeditions.map((item)=>item.id)); const evidenceIds=new Set();
    if (!state.archiveMeta?.archiveId) issues.push('Archive metadata has no stable archive ID.');
    if (state.archiveMeta?.format && state.archiveMeta.format !== ARCHIVE_FORMAT) issues.push(`Unexpected archive format: ${state.archiveMeta.format}.`);
    state.specimens.forEach((item,index)=>{
      const label=item.title || item.id || `Specimen ${index+1}`;
      if (!item.id) issues.push(`Specimen ${index+1} has no ID.`); else if (ids.has(item.id)) issues.push(`Duplicate specimen ID: ${item.id}.`); else ids.add(item.id);
      if (!item.url) issues.push(`${label} has no source URL.`);
      if (item.expeditionId && !expeditionIds.has(item.expeditionId)) issues.push(`${label} references a missing expedition.`);
      (item.relationships||[]).forEach((link)=>{ if (!state.specimens.some((candidate)=>candidate.id===link.targetId)) issues.push(`${label} has a broken specimen relationship.`); if(link.targetId===item.id)issues.push(`${label} relates to itself.`); });
      (item.evidence||[]).forEach((evidence)=>{
        if (!evidence.id) issues.push(`${label}: ${evidence.name || 'evidence'} has no ID.`); else if(evidenceIds.has(evidence.id)) issues.push(`Duplicate evidence ID: ${evidence.id}.`); else evidenceIds.add(evidence.id);
        if (!evidence.hash) issues.push(`${label}: ${evidence.name} has no integrity hash.`);
        if (!evidence.dataUrl && !evidence.content) issues.push(`${label}: ${evidence.name} has no payload.`);
      });
    });
    return issues;
  }

  function validateArchive() {
    const issues=collectArchiveIssues();
    lastValidationReport={ok:issues.length===0,issues,checkedAt:new Date().toISOString(),mode:'structure',summary:issues.length ? issues.slice(0,4).join(' ') : `${state.specimens.length} specimens, ${state.expeditions.length} expeditions, ${state.trailEntries.length} trail visits, and ${state.specimens.reduce((sum,item)=>sum+(item.evidence?.length||0),0)} evidence records were structurally checked.`};
    render(); showToast(lastValidationReport.ok?'Archive structure passed validation.':`${issues.length} archive issue${issues.length===1?'':'s'} found.`);
  }

  async function verifyEvidenceIntegrity() {
    const evidenceRows=state.specimens.flatMap((specimen)=>(specimen.evidence||[]).map((evidence)=>({specimen,evidence})));
    if (!evidenceRows.length) { showToast('There are no evidence records to verify.'); return; }
    showToast(`Verifying ${evidenceRows.length} evidence record${evidenceRows.length===1?'':'s'}…`,5000);
    const issues=collectArchiveIssues(); let verified=0;
    for (const row of evidenceRows) {
      const payload=row.evidence.dataUrl || row.evidence.content || JSON.stringify(row.evidence.meta || {});
      if (!payload || !row.evidence.hash) continue;
      const actual=await sha256(payload); verified+=1;
      if (actual && actual !== row.evidence.hash) issues.push(`${row.specimen.title || row.specimen.id}: ${row.evidence.name} failed its SHA-256 integrity check.`);
    }
    lastValidationReport={ok:issues.length===0,issues,checkedAt:new Date().toISOString(),mode:'integrity',summary:issues.length ? `${verified} evidence payloads were recomputed. ${issues.slice(0,3).join(' ')}` : `${verified} evidence payloads were recomputed and matched their stored SHA-256 hashes.`};
    render();showToast(lastValidationReport.ok?'Evidence integrity verified.':`${issues.length} validation issue${issues.length===1?'':'s'} found.`);
  }

  function archiveManifest(snapshot=state) {
    const specimens=snapshot.specimens || []; const expeditions=snapshot.expeditions || []; const pages=snapshot.pages || {}; const evidence=specimens.reduce((sum,item)=>sum+(item.evidence?.length||0),0);
    return {specimens:specimens.length,expeditions:expeditions.length,pages:Object.keys(pages).length,trailEntries:(snapshot.trailEntries||[]).length,domains:new Set(specimens.map((item)=>safeHostname(item.url))).size,evidenceRecords:evidence,evidenceBytes:specimens.reduce((sum,item)=>sum+(item.evidence||[]).reduce((subtotal,record)=>subtotal+evidencePayloadSize(record),0),0),serializedBytes:new Blob([JSON.stringify(snapshot)]).size};
  }

  function buildArchivePayload(options={}) {
    const includeEvidencePayloads=options.includeEvidencePayloads !== false;
    const specimens=state.specimens.map((item)=>includeEvidencePayloads?item:{...item,evidence:(item.evidence||[]).map(evidenceIndexEntry)});
    return {format:ARCHIVE_FORMAT,formatVersion:ARCHIVE_FORMAT_VERSION,app:APP_NAME,releaseVersion:VERSION,exportedAt:new Date().toISOString(),schemaVersion:SCHEMA_VERSION,archiveMeta:normalizeArchiveMeta(state.archiveMeta),manifest:archiveManifest(state),specimens,pages:state.pages||{},expeditions:state.expeditions||[],trailEntries:state.trailEntries||[],customTaxonomy:state.customTaxonomy||emptyCustomTaxonomy()};
  }

  async function exportJson() {
    const payload=buildArchivePayload();
    const integritySource=JSON.stringify({archiveMeta:payload.archiveMeta,specimens:payload.specimens,pages:payload.pages,expeditions:payload.expeditions,trailEntries:payload.trailEntries,customTaxonomy:payload.customTaxonomy});
    payload.integrity={algorithm:'SHA-256',hash:await sha256(integritySource),scope:'archive-records'};
    downloadText(`internet-field-guide-${dateStamp()}.json`,JSON.stringify(payload,null,2),'application/json');
    showToast('Stable JSON archive exported.');
  }

  function csvCell(value) { const text=Array.isArray(value)?value.join('; '):String(value??''); return `"${text.replace(/"/g,'""')}"`; }
  function exportCsv() {
    const header=['specimen_number','id','title','url','canonical_url','observed_at','updated_at','annotation_type','observation','interpretation','confidence','habitat','condition','behavior','specimen_type','rarity','field_mark','revisit_on','tags','expedition','evidence_count','external_archive_url','archived','anchor_status'];
    const ordered=[...state.specimens].sort((a,b)=>String(a.createdAt).localeCompare(String(b.createdAt)));
    const rows=ordered.map((item,index)=>[String(index+1).padStart(4,'0'),item.id,item.title,item.url,item.canonicalUrl,item.createdAt,item.updatedAt,item.annotationType,item.observation,item.interpretation,item.confidence,item.habitat,item.condition,item.behavior,item.specimenType,item.rarity,item.fieldMark,item.revisitOn,item.tags||[],getExpedition(item.expeditionId)?.name||'',item.evidence?.length||0,item.externalArchiveUrl||'',item.archived?'yes':'no',item.annotationStatus?.status||'unchecked'].map(csvCell).join(','));
    downloadText(`internet-field-guide-index-${dateStamp()}.csv`,[header.map(csvCell).join(','),...rows].join('\r\n'),'text/csv;charset=utf-8');
    showToast('CSV specimen index exported.');
  }

  function escapeEmbeddedJson(value) { return JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029'); }

  function exportPortableArchive() {
    const payload=buildArchivePayload(); const data=escapeEmbeddedJson(payload); const manifest=payload.manifest;
    const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${APP_NAME} Portable Archive</title><style>
:root{color-scheme:light dark;--bg:#ebe7dc;--panel:#fffaf0;--panel2:#e2dccf;--ink:#20231f;--muted:#696d65;--line:#bfb5a2;--accent:#e77c1b;--violet:#72518b}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,sans-serif}button,input,select{font:inherit}button{cursor:pointer}.shell{min-height:100vh}.hero{padding:34px clamp(18px,5vw,72px);border-bottom:1px solid var(--line);background:var(--panel)}.eyebrow{color:var(--accent);font-size:11px;font-weight:800;letter-spacing:.16em}.hero h1{margin:5px 0;font:700 clamp(30px,5vw,58px)/1 Georgia,serif}.hero p{max-width:760px;color:var(--muted)}.manifest{display:flex;flex-wrap:wrap;gap:7px;margin-top:18px}.manifest span{padding:6px 9px;border:1px solid var(--line);border-radius:999px;background:var(--bg);font-size:11px}.tools{position:sticky;top:0;z-index:5;display:grid;grid-template-columns:minmax(220px,2fr) repeat(3,minmax(130px,1fr)) auto;gap:8px;padding:12px clamp(18px,5vw,72px);border-bottom:1px solid var(--line);background:color-mix(in srgb,var(--bg) 92%,transparent);backdrop-filter:blur(12px)}.tools input,.tools select,.tools button{min-height:42px;padding:9px 11px;border:1px solid var(--line);border-radius:9px;background:var(--panel);color:var(--ink)}main{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,420px);gap:18px;padding:22px clamp(18px,5vw,72px) 60px}.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(285px,1fr));gap:12px;align-content:start}.card{padding:16px;border:1px solid var(--line);border-radius:14px;background:var(--panel);text-align:left;color:var(--ink)}.card:hover,.card:focus{outline:3px solid color-mix(in srgb,var(--accent) 45%,transparent)}.card .meta{display:flex;justify-content:space-between;color:var(--muted);font-size:10px}.card h2{margin:9px 0 4px;font:700 20px/1.15 Georgia,serif}.card p{display:-webkit-box;overflow:hidden;-webkit-line-clamp:4;-webkit-box-orient:vertical;color:var(--muted);white-space:pre-wrap}.badges{display:flex;flex-wrap:wrap;gap:5px;margin-top:10px}.badges span{padding:4px 7px;border-radius:999px;background:var(--bg);font-size:9px}.detail{position:sticky;top:78px;align-self:start;max-height:calc(100vh - 100px);overflow:auto;padding:20px;border:1px solid var(--line);border-radius:14px;background:var(--panel)}.detail.empty{color:var(--muted)}.detail h2{font:700 27px/1.15 Georgia,serif}.detail h3{margin:20px 0 5px;color:var(--accent);font-size:11px;text-transform:uppercase;letter-spacing:.12em}.detail p,.detail blockquote{white-space:pre-wrap}.detail a{color:var(--violet);overflow-wrap:anywhere}.detail dl{display:grid;grid-template-columns:1fr 1fr;gap:6px}.detail dl div{padding:8px;border-radius:8px;background:var(--bg)}.detail dt{color:var(--muted);font-size:9px}.detail dd{margin:2px 0;font-size:11px}.evidence{display:grid;gap:8px}.evidence figure,.evidence .file{margin:0;padding:8px;border:1px solid var(--line);border-radius:9px;background:var(--bg)}.evidence img{width:100%;max-height:320px;object-fit:contain;background:#111}.evidence figcaption,.file small,.file code{display:block;color:var(--muted);font-size:9px;overflow-wrap:anywhere}.empty-result{padding:30px;color:var(--muted)}@media(max-width:920px){.tools{grid-template-columns:1fr 1fr}.tools input{grid-column:1/-1}main{grid-template-columns:1fr}.detail{position:relative;top:auto;max-height:none;order:-1}}@media(max-width:560px){.tools{grid-template-columns:1fr}main{padding-inline:12px}.hero{padding-inline:18px}}@media(prefers-color-scheme:dark){:root{--bg:#171a18;--panel:#222721;--panel2:#2c322b;--ink:#f3eee2;--muted:#aaa99f;--line:#484d45;--accent:#ff982f;--violet:#d0ade6}}
</style></head><body><div class="shell"><header class="hero"><div class="eyebrow">READ-ONLY PORTABLE ARCHIVE</div><h1>${APP_NAME}</h1><p>This self-contained file carries the complete local archive and a viewer. It makes no network requests except when you explicitly open a specimen source.</p><div class="manifest"><span>${manifest.specimens} specimens</span><span>${manifest.expeditions} expeditions</span><span>${manifest.domains} domains</span><span>${manifest.evidenceRecords} evidence records</span><span>Schema ${SCHEMA_VERSION}</span><span>Archive ${escapeHtml(truncate(payload.archiveMeta.archiveId,20))}</span></div></header><div class="tools"><input id="q" type="search" placeholder="Search observations, tags, domains, and expeditions"><select id="type"><option value="">All specimen types</option></select><select id="expedition"><option value="">All expeditions</option></select><select id="domain"><option value="">All domains</option></select><button id="download">Download JSON</button></div><main><section class="cards" id="cards"></section><aside class="detail empty" id="detail">Select a specimen to inspect its complete record.</aside></main></div><script type="application/json" id="ifg-data">${data}<\/script><script>
(function(){'use strict';var archive=JSON.parse(document.getElementById('ifg-data').textContent);var specimens=archive.specimens||[];var expeditions=new Map((archive.expeditions||[]).map(function(x){return[x.id,x]}));var q=document.getElementById('q'),type=document.getElementById('type'),expedition=document.getElementById('expedition'),domain=document.getElementById('domain'),cards=document.getElementById('cards'),detail=document.getElementById('detail');function esc(v){return String(v==null?'':v).replace(/[&<>\"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[c]})}function host(u){try{return new URL(u).hostname}catch(e){return u||'unknown'}}function safe(u){try{var x=new URL(u);return x.protocol==='http:'||x.protocol==='https:'?x.href:''}catch(e){return''}}function options(node,values){values.forEach(function(v){var o=document.createElement('option');o.value=v;o.textContent=v;node.appendChild(o)})}options(type,Array.from(new Set(specimens.map(function(x){return x.specimenType}).filter(Boolean))).sort());options(expedition,Array.from(expeditions.values()).map(function(x){return x.name}).sort());options(domain,Array.from(new Set(specimens.map(function(x){return host(x.url)}))).sort());function blob(x){var e=expeditions.get(x.expeditionId);return[x.title,x.url,x.observation,x.interpretation,x.habitat,x.condition,x.behavior,x.specimenType,x.rarity,x.fieldMark,(x.tags||[]).join(' '),e&&e.name].join(' ').toLowerCase()}function render(){var query=q.value.trim().toLowerCase();var rows=specimens.filter(function(x){var e=expeditions.get(x.expeditionId);return(!query||blob(x).indexOf(query)>=0)&&(!type.value||x.specimenType===type.value)&&(!expedition.value||(e&&e.name===expedition.value))&&(!domain.value||host(x.url)===domain.value)});cards.innerHTML=rows.map(function(x,i){var e=expeditions.get(x.expeditionId);return'<button class="card" data-id="'+esc(x.id)+'"><div class="meta"><span>SPECIMEN '+String(i+1).padStart(4,'0')+'</span><span>'+esc((x.createdAt||'').slice(0,10))+'</span></div><h2>'+esc(x.title||'Untitled specimen')+'</h2><small>'+esc(host(x.url))+'</small><p>'+esc(x.observation||'No observation recorded.')+'</p><div class="badges"><span>'+esc(x.specimenType||'Unclassified')+'</span><span>'+esc(x.confidence||'')+' confidence</span>'+(e?'<span>'+esc(e.name)+'</span>':'')+(x.archived?'<span>Archived</span>':'')+'</div></button>'}).join('')||'<p class="empty-result">No specimens match these filters.</p>';cards.querySelectorAll('[data-id]').forEach(function(b){b.addEventListener('click',function(){show(b.dataset.id)})})}function evidenceHtml(items){return(items||[]).map(function(e){if(e.dataUrl&&String(e.mime||'').indexOf('image/')===0)return'<figure><img src="'+esc(e.dataUrl)+'" alt="'+esc(e.name||'Evidence image')+'"><figcaption>'+esc(e.name||'Evidence')+'</figcaption><code>'+esc(e.hash?'SHA-256 '+e.hash:'Hash unavailable')+'</code></figure>';return'<div class="file"><b>'+esc(e.name||'Evidence')+'</b><small>'+esc(e.kind||'document')+' · '+esc(e.mime||'')+'</small><code>'+esc(e.hash?'SHA-256 '+e.hash:'Hash unavailable')+'</code></div>'}).join('')}function show(id){var x=specimens.find(function(s){return s.id===id});if(!x)return;var e=expeditions.get(x.expeditionId);detail.classList.remove('empty');detail.innerHTML='<div class="eyebrow">SPECIMEN RECORD</div><h2>'+esc(x.title||'Untitled specimen')+'</h2><a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(x.url)+'</a><div class="badges"><span>'+esc(x.fieldMark||'')+'</span><span>'+esc(x.specimenType||'')+'</span><span>'+esc(x.habitat||'')+'</span>'+(x.tags||[]).map(function(t){return'<span>#'+esc(t)+'</span>'}).join('')+'</div><dl><div><dt>Observed</dt><dd>'+esc(x.createdAt||'')+'</dd></div><div><dt>Updated</dt><dd>'+esc(x.updatedAt||'')+'</dd></div><div><dt>Confidence</dt><dd>'+esc(x.confidence||'')+'</dd></div><div><dt>Rarity</dt><dd>'+esc(x.rarity||'')+'</dd></div><div><dt>Expedition</dt><dd>'+esc(e?e.name:'None')+'</dd></div><div><dt>Evidence</dt><dd>'+String((x.evidence||[]).length)+'</dd></div></dl><h3>Observation</h3><p>'+esc(x.observation||'No observation recorded.')+'</p>'+(x.interpretation?'<h3>Interpretation</h3><p>'+esc(x.interpretation)+'</p>':'')+(x.selectedText?'<h3>Selected text</h3><blockquote>'+esc(x.selectedText)+'</blockquote>':'')+(x.alternatives?'<h3>Alternative explanations</h3><p>'+esc(x.alternatives)+'</p>':'')+(x.questions?'<h3>Questions raised</h3><p>'+esc(x.questions)+'</p>':'')+((x.evidence||[]).length?'<h3>Evidence</h3><div class="evidence">'+evidenceHtml(x.evidence)+'</div>':'')};[q,type,expedition,domain].forEach(function(n){n.addEventListener('input',render);n.addEventListener('change',render)});document.getElementById('download').addEventListener('click',function(){var blob=new Blob([JSON.stringify(archive,null,2)],{type:'application/json'}),u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download='internet-field-guide-portable.json';a.click();setTimeout(function(){URL.revokeObjectURL(u)},1000)});render();if(specimens[0])show(specimens[0].id)})();
<\/script></body></html>`;
    downloadText(`internet-field-guide-portable-${dateStamp()}.html`,html,'text/html');showToast('Portable read-only archive exported.');
  }

  function exportMarkdown() {
    const sorted = [...state.specimens].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    const lines = [
      `# ${APP_NAME}`,
      '',
      `Exported ${formatDateTime(new Date().toISOString())}`,
      '',
      `Specimens: ${sorted.length}  `,
      `Expeditions: ${state.expeditions.length}  `,
      `Recorded trail visits: ${state.trailEntries.length}`,
      '',
      '---',
      ''
    ];

    if (state.expeditions.length) {
      lines.push('## Expeditions', '');
      state.expeditions.forEach((expedition) => {
        lines.push(`### ${expedition.name}`, '', `- **Question:** ${expedition.question || 'Not recorded'}`, `- **Status:** ${capitalize(expedition.status)}`, `- **Specimens:** ${expeditionSpecimens(expedition.id).length}`, `- **Started:** ${formatDateTime(expedition.startedAt)}`, '');
      });
      lines.push('---', '');
    }

    sorted.forEach((item, index) => {
      const expedition = getExpedition(item.expeditionId);
      const links = relatedSpecimensFor(item.id);
      lines.push(
        `## Specimen ${String(index + 1).padStart(4, '0')}: ${item.title || 'Untitled specimen'}`,
        '',
        `- **Observed:** ${formatDateTime(item.createdAt)}`,
        `- **URL:** ${item.url}`,
        `- **Expedition:** ${expedition?.name || 'None'}`,
        `- **Discovery source:** ${item.discoveryPath || 'Not recorded'}`,
        `- **Relationships:** ${links.length}`,
        `- **Field mark:** ${item.fieldMark || ''}`,
        `- **Habitat:** ${item.habitat || ''}`,
        `- **Condition:** ${item.condition || ''}`,
        `- **Behavior:** ${item.behavior || ''}`,
        `- **Type:** ${item.specimenType || ''}`,
        `- **Rarity:** ${item.rarity || ''}`,
        `- **Confidence:** ${item.confidence || ''}`,
        `- **Revisit:** ${item.revisitOn || 'Not scheduled'}`,
        `- **Tags:** ${(item.tags || []).join(', ') || 'None'}`,
        `- **Evidence records:** ${item.evidence?.length || 0}`,
        `- **External archive:** ${item.externalArchiveUrl || 'Not recorded'}`,
        `- **Integrity coverage:** ${(item.evidence || []).filter((evidence) => evidence.hash).length}/${item.evidence?.length || 0} hashed`,
        '',
        '### Observation',
        '',
        item.observation || '_No observation recorded._',
        '',
        '### Interpretation',
        '',
        item.interpretation || '_No interpretation recorded._',
        ''
      );
      if (links.length) lines.push('### Related specimens', '', ...links.map((link) => `- ${link.type}: ${link.item.title}`), '');
      if (item.evidence?.length) lines.push('### Evidence index', '', ...item.evidence.map((evidence) => `- ${evidence.name} · ${evidenceKindLabel(evidence.kind)} · ${formatBytes(evidencePayloadSize(evidence))}${evidence.hash ? ` · SHA-256 ${evidence.hash}` : ''}`), '');
      if (item.selectedText) lines.push('### Selected text', '', `> ${item.selectedText.replace(/\n/g, '\n> ')}`, '');
      if (item.alternatives) lines.push('### Alternative explanations', '', item.alternatives, '');
      if (item.questions) lines.push('### Questions raised', '', item.questions, '');
      lines.push('---', '');
    });

    downloadText(`internet-field-guide-${dateStamp()}.md`, lines.join('\n'), 'text/markdown');
    showToast('Markdown notebook exported.');
  }
  function exportHtml() {
    const sorted = [...state.specimens].sort(sortNewest);
    const cards = sorted.map((item, index) => {
      const evidence = (item.evidence || []).map((evidence) => evidence.dataUrl && /^image\//.test(evidence.mime || '') ? `<figure><img src="${escapeAttr(evidence.dataUrl)}" alt="${escapeAttr(evidence.name || 'Evidence image')}"><figcaption>${escapeHtml(evidence.name)} · ${escapeHtml(evidenceKindLabel(evidence.kind))}</figcaption></figure>` : `<div class="evidence-file"><b>${escapeHtml(evidence.name)}</b><small>${escapeHtml(evidenceKindLabel(evidence.kind))} · ${formatBytes(evidencePayloadSize(evidence))}</small><code>${evidence.hash ? `SHA-256 ${escapeHtml(evidence.hash)}` : 'Hash unavailable'}</code></div>`).join('');
      const expedition = getExpedition(item.expeditionId);
      return `<article class="card" data-search="${escapeAttr(searchBlob(item))}">
        <div class="meta"><span>SPECIMEN ${String(index + 1).padStart(4, '0')}</span><span>${escapeHtml(formatDate(item.createdAt))}</span></div>
        <h2><span>${escapeHtml(FIELD_MARK_ICONS[item.fieldMark] || '◉')}</span>${escapeHtml(item.title || 'Untitled specimen')}</h2>
        <a href="${escapeAttr(safeExternalUrl(item.url) || '#')}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.url)}</a>
        ${expedition ? `<div class="expedition">◇ ${escapeHtml(expedition.name)}</div>` : ''}
        <div class="badges"><b>${escapeHtml(item.specimenType || '')}</b><b>${escapeHtml(item.habitat || '')}</b><b>${escapeHtml(item.confidence || '')} confidence</b>${(item.tags || []).map((tag) => `<b>#${escapeHtml(tag)}</b>`).join('')}</div>
        <h3>Observation</h3><p>${escapeHtml(item.observation || 'No observation recorded.')}</p>
        ${item.interpretation ? `<h3>Interpretation</h3><p>${escapeHtml(item.interpretation)}</p>` : ''}
        ${item.selectedText ? `<blockquote>${escapeHtml(item.selectedText)}</blockquote>` : ''}
        ${evidence ? `<div class="evidence">${evidence}</div>` : ''}
      </article>`;
    }).join('');
    const expeditionIndex = state.expeditions.map((item) => `<span>${escapeHtml(item.name)} · ${expeditionSpecimens(item.id).length}</span>`).join('');
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${APP_NAME}</title><style>
      :root{color-scheme:light dark;--bg:#ebe7dc;--card:#fffaf0;--ink:#20231f;--muted:#6c7067;--line:#c6bdab;--accent:#e77c1b}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif}header{padding:44px clamp(20px,5vw,72px);border-bottom:1px solid var(--line)}h1{margin:0;font:700 clamp(32px,5vw,64px)/1 Georgia,serif}header p{color:var(--muted);max-width:700px}.expeditions{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}.expeditions span,.expedition{display:inline-block;padding:5px 8px;border-radius:999px;background:var(--bg);color:var(--muted);font-size:11px}.tools{position:sticky;top:0;padding:12px clamp(20px,5vw,72px);background:color-mix(in srgb,var(--bg) 92%,transparent);backdrop-filter:blur(12px);border-bottom:1px solid var(--line)}input{width:min(620px,100%);padding:12px 14px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink)}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(360px,100%),1fr));gap:18px;padding:28px clamp(20px,5vw,72px) 70px}.card{padding:20px;border:1px solid var(--line);border-radius:16px;background:var(--card)}.card[hidden]{display:none}.meta{display:flex;justify-content:space-between;color:var(--muted);font-size:11px;letter-spacing:.08em}.card h2{display:flex;gap:10px;margin:12px 0 5px;font:700 25px/1.15 Georgia,serif}.card>a{color:var(--muted);font-size:12px;overflow-wrap:anywhere}.card h3{margin:18px 0 5px;font-size:12px;text-transform:uppercase;letter-spacing:.1em;color:var(--accent)}.card p{white-space:pre-wrap}.badges{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}.badges b{padding:4px 8px;border-radius:999px;background:var(--bg);font-size:10px}.evidence{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-top:16px}.evidence img{width:100%;max-height:260px;object-fit:contain;border:1px solid var(--line);border-radius:8px;background:#111}.evidence figure{margin:0}.evidence figcaption,.evidence-file small,.evidence-file code{display:block;color:var(--muted);font-size:10px;overflow-wrap:anywhere}.evidence-file{padding:10px;border:1px solid var(--line);border-radius:8px;background:var(--bg)}blockquote{margin:16px 0;padding:12px 16px;border-left:4px solid var(--accent);background:var(--bg)}@media(prefers-color-scheme:dark){:root{--bg:#171a18;--card:#222721;--ink:#f3eee2;--muted:#a8aa9f;--line:#464b43;--accent:#ff982f}}
    </style></head><body><header><div>PERSONAL WEB ARCHIVE</div><h1>${APP_NAME}</h1><p>Exported ${escapeHtml(formatDateTime(new Date().toISOString()))}. ${sorted.length} specimens across ${new Set(sorted.map((item) => safeHostname(item.url))).size} domains and ${state.expeditions.length} expeditions.</p>${expeditionIndex ? `<div class="expeditions">${expeditionIndex}</div>` : ''}</header><div class="tools"><input id="search" type="search" placeholder="Search the field guide…"></div><main id="cards">${cards || '<p>No specimens were exported.</p>'}</main><script>const q=document.getElementById('search');q.addEventListener('input',()=>{const v=q.value.toLowerCase().trim();document.querySelectorAll('.card').forEach(c=>c.hidden=v&&!c.dataset.search.includes(v));});<\/script></body></html>`;
    downloadText(`internet-field-guide-${dateStamp()}.html`, html, 'text/html');
    showToast('Self-contained HTML field guide exported.');
  }
  async function importJson(event) {
    const input = event.currentTarget || event.target;
    const file = input?.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const incoming = Array.isArray(parsed) ? parsed : parsed.specimens;
      if (!Array.isArray(incoming)) throw new Error('No specimens array found');
      if (parsed.integrity?.algorithm === 'SHA-256' && parsed.integrity.hash) {
        const integritySource=JSON.stringify({archiveMeta:parsed.archiveMeta,specimens:parsed.specimens,pages:parsed.pages,expeditions:parsed.expeditions,trailEntries:parsed.trailEntries,customTaxonomy:parsed.customTaxonomy});
        const actualHash=await sha256(integritySource);
        if (actualHash && actualHash !== parsed.integrity.hash && !confirm('ARCHIVE INTEGRITY WARNING\n\nThe imported archive does not match its recorded SHA-256 hash. The file may be incomplete or modified.\n\nContinue importing anyway?')) return;
      }
      const preview = confirm(`IMPORT PREVIEW\n\n${incoming.length} specimens · ${Array.isArray(parsed.expeditions) ? parsed.expeditions.length : 0} expeditions · ${Object.keys(parsed.pages || {}).length} page records\n\nMerge with this archive? Importing creates an automatic restore point.`);
      if (!preview) return;
      const mode = confirm(`Import ${incoming.length} specimens${Array.isArray(parsed.expeditions) ? ` and ${parsed.expeditions.length} expeditions` : ''}?\n\nOK: merge with this archive\nCancel: stop import`);
      if (!mode) return;
      await createRestorePoint('Automatic backup before import');
      const byId = new Map(state.specimens.map((item) => [item.id, item]));
      incoming.forEach((item) => {
        if (!item || typeof item !== 'object') return;
        const id = item.id || makeId();
        byId.set(id, normalizeSpecimen({ ...item, id }));
      });
      state.specimens = [...byId.values()];
      if (parsed.pages && typeof parsed.pages === 'object') state.pages = { ...(state.pages || {}), ...normalizePages(parsed.pages) };
      if (Array.isArray(parsed.expeditions)) {
        const expeditionsById = new Map(state.expeditions.map((item) => [item.id, item]));
        parsed.expeditions.forEach((item) => { const normalized = normalizeExpedition(item); expeditionsById.set(normalized.id, normalized); });
        state.expeditions = [...expeditionsById.values()];
      }
      if (parsed.customTaxonomy) state.customTaxonomy = mergeCustomTaxonomy(state.customTaxonomy, parsed.customTaxonomy);
      if (Array.isArray(parsed.trailEntries)) {
        const trailById = new Map(state.trailEntries.map((item) => [item.id, item]));
        parsed.trailEntries.forEach((item) => { if (item?.id) trailById.set(item.id, item); });
        state.trailEntries = [...trailById.values()].sort((a, b) => String(a.visitedAt).localeCompare(String(b.visitedAt))).slice(-500);
      }
      state.schemaVersion = SCHEMA_VERSION;
      state.archiveMeta = normalizeArchiveMeta(state.archiveMeta);
      state.archiveMeta.importHistory = [...(state.archiveMeta.importHistory || []), { importedAt: new Date().toISOString(), sourceArchiveId: parsed.archiveMeta?.archiveId || '', sourceRelease: parsed.releaseVersion || parsed.version || '', specimenCount: incoming.length }].slice(-25);
      persistState();
      restoreAnnotations();
      render();
      showToast(`${incoming.length} specimens imported.`);
    } catch (error) {
      console.error(`${APP_NAME}: import failed`, error);
      showToast('That file could not be imported as an INTERNET FIELD GUIDE archive.', 5200);
    } finally {
      if (input) input.value = '';
    }
  }
  function downloadText(filename, text, type) {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function applyMarksVisibility() {
    document.documentElement.classList.toggle('ifg-hide-page-marks', !settings.marksVisible);
  }

  function showSaveStatus(text) {
    clearTimeout(saveStatusTimer);
    const node = root.getElementById('ifg-save-status');
    if (node) node.innerHTML = `<i class="lit"></i> ${escapeHtml(text)}`;
    saveStatusTimer = setTimeout(() => {
      const current = root.getElementById('ifg-save-status');
      if (current) current.innerHTML = '<i></i> Local only';
    }, 1800);
  }

  function showToast(message, duration = 2800) {
    const toast = root.getElementById('ifg-toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => toast.classList.remove('show'), duration);
  }

  function flashTarget(target) {
    const oldTransition = target.style.transition;
    const oldBoxShadow = target.style.boxShadow;
    target.style.transition = 'box-shadow 160ms ease';
    target.style.boxShadow = '0 0 0 8px rgba(255, 145, 26, 0.28)';
    setTimeout(() => {
      target.style.boxShadow = oldBoxShadow;
      target.style.transition = oldTransition;
    }, 1100);
  }

  function getRangeContextElement(range) {
    const node = range.commonAncestorContainer;
    if (node.nodeType === Node.ELEMENT_NODE) return node;
    return node.parentElement;
  }

  function buildSelector(element) {
    if (!(element instanceof Element)) return '';
    if (element.id && !/\s/.test(element.id)) return `#${cssEscape(element.id)}`;

    const parts = [];
    let node = element;
    while (node && node !== document.body && node !== document.documentElement) {
      let part = node.localName;
      if (!part) break;
      const stableClasses = [...node.classList]
        .filter((className) => !className.startsWith('ifg-') && /^[a-zA-Z_-][\w-]*$/.test(className))
        .slice(0, 2);
      if (stableClasses.length) part += stableClasses.map((className) => `.${cssEscape(className)}`).join('');
      const siblings = node.parentElement ? [...node.parentElement.children].filter((child) => child.localName === node.localName) : [];
      if (siblings.length > 1) part += `:nth-of-type(${siblings.indexOf(node) + 1})`;
      parts.unshift(part);
      const selector = parts.join(' > ');
      try {
        if (document.querySelectorAll(selector).length === 1) return selector;
      } catch {}
      node = node.parentElement;
    }
    return `body > ${parts.join(' > ')}`;
  }

  function describeElement(element) {
    const tag = element.tagName.toLowerCase();
    const text = (element.getAttribute('aria-label') || element.getAttribute('title') || element.textContent || '').trim().replace(/\s+/g, ' ');
    const role = element.getAttribute('role');
    const type = element.getAttribute('type');
    const base = role || type || ({ a: 'Link', button: 'Button', img: 'Image', input: 'Input', form: 'Form', nav: 'Navigation', dialog: 'Dialog', aside: 'Sidebar', header: 'Header', footer: 'Footer' })[tag] || capitalize(tag);
    return text ? `${capitalize(base)}: ${truncate(text, 72)}` : capitalize(base);
  }

  function specimenNumber(item) {
    const sorted = [...state.specimens].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    const index = sorted.findIndex((specimen) => specimen.id === item.id);
    return `SPECIMEN ${String(index + 1).padStart(4, '0')}`;
  }


  function isRevisitDue(item) {
    if (!item?.revisitOn) return false;
    const due = new Date(`${item.revisitOn}T23:59:59`);
    return Number.isFinite(due.getTime()) && due.getTime() < Date.now();
  }

  function searchBlob(item) {
    const expedition = getExpedition(item.expeditionId);
    const related = relatedSpecimensFor(item.id).map((link) => `${link.type} ${link.item.title}`);
    return [item.title, item.url, item.pageTitle, item.observation, item.interpretation, item.fieldMark, item.habitat, item.condition, item.behavior, item.specimenType, item.rarity, item.revisitOn, item.discoveryPath, expedition?.name, expedition?.question, ...related, ...(item.tags || [])].join(' ').toLowerCase();
  }
  function sortNewest(a, b) {
    return String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt));
  }

  function makeArchiveId() {
    try { if (crypto?.randomUUID) return `ifg-archive-${crypto.randomUUID()}`; } catch {}
    return `ifg-archive-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }

  function makeId() {
    return `ifg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function safeHostname(url) {
    try { return new URL(url).hostname; } catch { return url || 'unknown'; }
  }

  function safeExternalUrl(url) {
    try {
      const parsed = new URL(String(url || ''), location.href);
      return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : '';
    } catch { return ''; }
  }

  function formatDate(iso) {
    if (!iso) return 'Unknown date';
    try { return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(iso)); } catch { return iso; }
  }

  function formatDateTime(iso) {
    if (!iso) return 'Unknown date';
    try { return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)); } catch { return iso; }
  }

  function dateStamp() {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function slugify(value) {
    return String(value || 'expedition').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'expedition';
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function truncate(value, length) {
    const text = String(value || '');
    return text.length > length ? `${text.slice(0, length - 1)}…` : text;
  }

  function capitalize(value) {
    const text = String(value || '');
    return text ? text[0].toUpperCase() + text.slice(1) : text;
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char]);
  }

  function escapeAttr(value) {
    return escapeHtml(value).replace(/`/g, '&#96;');
  }

  function cssEscape(value) {
    if (window.CSS?.escape) return CSS.escape(String(value));
    return String(value).replace(/[^a-zA-Z0-9_-]/g, (char) => `\\${char}`);
  }

  function uiCss() {
    return `
      :host { all: initial; }
      *, *::before, *::after { box-sizing: border-box; }
      button, input, textarea, select { font: inherit; }
      button { cursor: pointer; }
      .ifg-shell {
        --bg: #f1eee6;
        --panel: #fbf8f0;
        --panel-2: #e9e3d5;
        --ink: #1d201e;
        --muted: #6b6d65;
        --line: #c9c0ae;
        --accent: #ec7f1b;
        --accent-2: #7f4d9b;
        --green: #4f6c52;
        --danger: #9c3b31;
        --shadow: 0 24px 70px rgba(22, 20, 16, 0.24);
        color: var(--ink);
        font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        line-height: 1.4;
        pointer-events: none;
      }
      .ifg-shell.theme-dark {
        --bg: #171a18;
        --panel: #202420;
        --panel-2: #292e29;
        --ink: #f2eee4;
        --muted: #aaa99f;
        --line: #454a43;
        --accent: #ff982f;
        --accent-2: #c6a2dd;
        --green: #9abd9b;
        --danger: #ef8273;
        --shadow: 0 24px 70px rgba(0, 0, 0, 0.48);
      }
      @media (prefers-color-scheme: dark) {
        .ifg-shell.theme-system {
          --bg: #171a18;
          --panel: #202420;
          --panel-2: #292e29;
          --ink: #f2eee4;
          --muted: #aaa99f;
          --line: #454a43;
          --accent: #ff982f;
          --accent-2: #c6a2dd;
          --green: #9abd9b;
          --danger: #ef8273;
          --shadow: 0 24px 70px rgba(0, 0, 0, 0.48);
        }
      }
      .ifg-tab {
        pointer-events: auto;
        position: fixed;
        top: 50%;
        right: 0;
        transform: translateY(-50%);
        width: 38px;
        min-height: 158px;
        padding: 12px 8px;
        border: 1px solid var(--line);
        border-right: 0;
        border-radius: 10px 0 0 10px;
        background: var(--panel);
        color: var(--ink);
        box-shadow: 0 10px 28px rgba(0,0,0,.18);
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        writing-mode: vertical-rl;
        letter-spacing: .16em;
        font-size: 10px;
        font-weight: 800;
        transition: transform .18s ease, right .24s ease;
      }
      .is-open .ifg-tab { right: 420px; }
      .cabinet-mode.is-open .ifg-tab { right: min(1180px, calc(100vw - 8px)); }
      .ifg-tab-dot.page-changed { background: var(--danger); border-color: var(--danger); }
      .ifg-tab-dot.page-unchanged { background: var(--green); border-color: var(--green); }
      .ifg-tab:hover { transform: translateY(-50%) translateX(-3px); }
      .ifg-tab-dot { width: 8px; height: 8px; border-radius: 50%; border: 1px solid var(--muted); background: transparent; }
      .ifg-tab-dot.has-specimens { background: var(--accent); border-color: var(--accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 20%, transparent); }
      .ifg-drawer {
        pointer-events: auto;
        position: fixed;
        top: 0;
        right: 0;
        width: 420px;
        max-width: calc(100vw - 18px);
        height: 100vh;
        background: var(--bg);
        color: var(--ink);
        border-left: 1px solid var(--line);
        box-shadow: var(--shadow);
        transform: translateX(102%);
        transition: transform .24s ease;
        display: grid;
        grid-template-rows: auto auto auto auto 1fr auto;
        overflow: hidden;
      }
      .is-open .ifg-drawer { transform: translateX(0); }
      .cabinet-mode .ifg-drawer { width: min(1180px, 100vw); max-width: 100vw; }
      .cabinet-mode .ifg-archive-section .ifg-card-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); align-items: start; }
      .ifg-header-actions, .ifg-heading-actions { display: flex; gap: 7px; }
      .ifg-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 18px 18px 14px; background: var(--panel); border-bottom: 1px solid var(--line); }
      .ifg-header h1 { margin: 2px 0 0; font-family: Georgia, "Times New Roman", serif; font-size: 20px; letter-spacing: .025em; }
      .ifg-kicker, .ifg-eyebrow { color: var(--accent); font-size: 9px; letter-spacing: .18em; font-weight: 900; }
      .ifg-icon-button { width: 32px; height: 32px; display: grid; place-items: center; border-radius: 50%; border: 1px solid var(--line); color: var(--muted); background: transparent; font-size: 22px; line-height: 1; }
      .ifg-icon-button:hover { color: var(--ink); border-color: var(--ink); }
      .ifg-page-strip { display: grid; grid-template-columns: 36px minmax(0,1fr) auto; gap: 10px; align-items: center; padding: 11px 16px; background: var(--panel-2); border-bottom: 1px solid var(--line); }
      .ifg-page-icon { width: 34px; height: 34px; display: grid; place-items: center; border-radius: 8px; background: var(--ink); color: var(--panel); font-weight: 900; }
      .ifg-page-copy { min-width: 0; display: flex; flex-direction: column; }
      .ifg-page-copy strong, .ifg-page-copy span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .ifg-page-copy strong { font-size: 12px; }
      .ifg-page-copy span { color: var(--muted); font-size: 10px; }
      .ifg-count, .ifg-page-status { min-width: 28px; height: 24px; display: grid; place-items: center; padding: 0 7px; border-radius: 12px; background: var(--panel); border: 1px solid var(--line); font-size: 9px; font-weight: 900; letter-spacing: .06em; }
      .ifg-page-status.page-changed { color: var(--danger); border-color: var(--danger); }
      .ifg-page-status.page-unchanged { color: var(--green); border-color: var(--green); }
      .ifg-nav { display: grid; grid-template-columns: repeat(5,1fr); background: var(--panel); border-bottom: 1px solid var(--line); }
      .ifg-nav-button { min-height: 43px; padding: 8px 4px; border: 0; border-bottom: 3px solid transparent; background: transparent; color: var(--muted); font-size: 10px; font-weight: 800; }
      .ifg-nav-button.active { color: var(--ink); border-bottom-color: var(--accent); }
      .ifg-nav-button span { display: inline-grid; place-items: center; min-width: 17px; height: 17px; margin-left: 3px; border-radius: 9px; background: var(--panel-2); font-size: 9px; }
      .ifg-main { overflow-y: auto; overscroll-behavior: contain; }
      .ifg-section { padding: 18px 16px 28px; }
      .ifg-section-heading { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; margin-bottom: 14px; }
      .ifg-section-heading h2 { margin: 2px 0 0; font-family: Georgia, "Times New Roman", serif; font-size: 22px; line-height: 1.1; }
      .ifg-action-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; }
      .ifg-action-card { min-height: 108px; padding: 13px; text-align: left; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); color: var(--ink); display: flex; flex-direction: column; align-items: flex-start; gap: 3px; }
      .ifg-action-card:hover, .ifg-action-card.active { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
      .ifg-action-icon { font-size: 22px; color: var(--accent); margin-bottom: auto; }
      .ifg-action-card strong { font-size: 13px; }
      .ifg-action-card small { color: var(--muted); font-size: 10px; line-height: 1.35; }
      .ifg-sensitive { margin-bottom: 11px; padding: 11px 12px; border: 1px solid color-mix(in srgb, var(--danger) 55%, var(--line)); border-radius: 10px; background: color-mix(in srgb, var(--danger) 8%, var(--panel)); }
      .ifg-sensitive strong { color: var(--danger); font-size: 11px; }
      .ifg-sensitive p { margin: 4px 0 0; color: var(--muted); font-size: 10px; }
      .ifg-wide-toggle { width: 100%; margin: 10px 0 14px; padding: 10px 12px; display: flex; justify-content: space-between; align-items: center; border-radius: 9px; border: 1px solid var(--line); background: var(--panel-2); color: var(--ink); font-size: 10px; }
      .ifg-wide-toggle strong { color: var(--green); letter-spacing: .12em; font-size: 9px; }
      .ifg-empty-note { padding: 28px 20px; border: 1px dashed var(--line); border-radius: 13px; text-align: center; background: color-mix(in srgb, var(--panel) 55%, transparent); }
      .ifg-empty-symbol { color: var(--accent); font-size: 32px; margin-bottom: 8px; }
      .ifg-empty-note strong { display: block; font-family: Georgia, "Times New Roman", serif; font-size: 17px; }
      .ifg-empty-note p { max-width: 290px; margin: 7px auto 14px; color: var(--muted); font-size: 11px; }
      .ifg-editor { border: 1px solid var(--line); border-radius: 13px; background: var(--panel); overflow: hidden; }
      .ifg-editor-banner { padding: 10px 12px; background: var(--panel-2); border-bottom: 1px solid var(--line); display: flex; flex-direction: column; gap: 4px; }
      .ifg-editor-banner span { color: var(--accent); font-size: 9px; letter-spacing: .16em; font-weight: 900; }
      .ifg-editor-banner em, .ifg-editor-banner code { color: var(--muted); font-size: 10px; font-style: normal; overflow-wrap: anywhere; }
      .ifg-field { display: flex; flex-direction: column; gap: 5px; padding: 10px 12px 0; }
      .ifg-field > span { font-size: 10px; font-weight: 800; }
      .ifg-field > small { color: var(--muted); font-size: 9px; }
      .ifg-field input, .ifg-field textarea, .ifg-field select, .ifg-search input, .ifg-filter-row select {
        width: 100%; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--ink); padding: 9px 10px; outline: none; font-size: 11px;
      }
      .ifg-field textarea { resize: vertical; min-height: 68px; }
      .ifg-field input:focus, .ifg-field textarea:focus, .ifg-field select:focus, .ifg-search input:focus, .ifg-filter-row select:focus { border-color: var(--accent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 20%, transparent); }
      .ifg-two-col { display: grid; grid-template-columns: 1fr 1fr; }
      .ifg-details { margin: 11px 12px 0; border: 1px solid var(--line); border-radius: 9px; overflow: hidden; }
      .ifg-details summary { padding: 10px; cursor: pointer; color: var(--muted); font-size: 10px; font-weight: 800; background: var(--bg); }
      .ifg-details-body { padding-bottom: 12px; border-top: 1px solid var(--line); }
      .ifg-evidence-block { margin: 11px 12px 0; padding: 11px; border: 1px solid var(--line); border-radius: 9px; background: var(--bg); }
      .ifg-evidence-heading { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
      .ifg-evidence-heading strong { font-size: 10px; }
      .ifg-evidence-heading span { color: var(--muted); font-size: 8px; text-align: right; }
      .ifg-evidence-add { display: block; margin-top: 9px; padding: 8px; border: 1px dashed var(--line); border-radius: 7px; color: var(--accent); text-align: center; font-size: 9px; font-weight: 800; cursor: pointer; }
      .ifg-evidence-grid { display: grid; grid-template-columns: repeat(2,1fr); gap: 7px; margin-top: 8px; }
      .ifg-evidence-grid figure { margin: 0; min-width: 0; border: 1px solid var(--line); border-radius: 7px; overflow: hidden; background: var(--panel); }
      .ifg-evidence-grid img { display: block; width: 100%; height: 90px; object-fit: contain; background: #111; }
      .ifg-evidence-grid figcaption { display: flex; justify-content: space-between; gap: 4px; padding: 5px 6px; color: var(--muted); font-size: 8px; }
      .ifg-evidence-grid button { border: 0; background: transparent; color: var(--danger); }
      .ifg-editor-actions { display: flex; justify-content: flex-end; gap: 8px; padding: 13px 12px; }
      .ifg-button, .ifg-small-button { border: 1px solid var(--line); border-radius: 8px; background: var(--panel); color: var(--ink); font-size: 10px; font-weight: 800; }
      .ifg-button { padding: 9px 12px; }
      .ifg-small-button { padding: 7px 10px; }
      .ifg-button.primary { background: var(--ink); color: var(--panel); border-color: var(--ink); }
      .ifg-button.ghost { background: transparent; }
      .ifg-button.danger { color: var(--danger); border-color: color-mix(in srgb, var(--danger) 55%, var(--line)); }
      .ifg-card-list { display: flex; flex-direction: column; gap: 10px; }
      .ifg-specimen-card { padding: 13px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); }
      .ifg-specimen-card[hidden] { display: none; }
      .ifg-card-topline { display: flex; justify-content: space-between; color: var(--muted); font-size: 8px; letter-spacing: .08em; }
      .ifg-specimen-number { color: var(--accent); font-weight: 900; }
      .ifg-card-title-row { display: flex; gap: 8px; align-items: flex-start; margin-top: 7px; }
      .ifg-card-title-row h3 { margin: 0 0 2px; }
      .ifg-field-mark { flex: 0 0 24px; width: 24px; height: 24px; display: grid; place-items: center; border-radius: 50%; background: var(--panel-2); color: var(--accent); font-weight: 900; }
      .ifg-specimen-card h3 { margin: 7px 0 2px; font-family: Georgia, "Times New Roman", serif; font-size: 16px; line-height: 1.2; }
      .ifg-card-url { color: var(--muted); font-size: 9px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ifg-specimen-card p { margin: 9px 0; font-size: 11px; color: var(--ink); }
      .ifg-badges { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 9px; }
      .ifg-card-evidence { display: flex; align-items: center; gap: 8px; margin-top: 9px; color: var(--muted); font-size: 8px; }
      .ifg-card-evidence img { width: 46px; height: 34px; object-fit: cover; border: 1px solid var(--line); border-radius: 5px; background: #111; }
      .ifg-specimen-card.revisit-due { border-color: color-mix(in srgb, var(--danger) 65%, var(--line)); }
      .ifg-badges span.due { color: var(--danger); }
      .ifg-badges span { padding: 4px 6px; border-radius: 999px; background: var(--panel-2); color: var(--muted); font-size: 8px; }
      .ifg-card-actions { display: flex; gap: 5px; margin-top: 10px; }
      .ifg-card-actions button { padding: 5px 7px; border: 0; border-radius: 6px; background: var(--bg); color: var(--muted); font-size: 9px; }
      .ifg-card-actions button:hover { color: var(--ink); }
      .ifg-search { position: relative; display: flex; align-items: center; margin-bottom: 8px; }
      .ifg-search span { position: absolute; left: 10px; color: var(--muted); }
      .ifg-search input { padding-left: 30px; }
      .ifg-filter-row { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; margin-bottom: 10px; }
      .ifg-filter-row-wide { grid-template-columns: repeat(3,1fr); }
      .ifg-filter-row select { padding: 8px; font-size: 9px; }
      .ifg-export-panel { display: grid; grid-template-columns: 1fr; gap: 1px; margin-bottom: 10px; border: 1px solid var(--line); border-radius: 9px; overflow: hidden; background: var(--line); }
      .ifg-export-panel[hidden] { display: none; }
      .ifg-export-panel button { padding: 10px; text-align: left; border: 0; background: var(--panel); color: var(--ink); font-size: 10px; }
      .ifg-revisit { margin-bottom: 12px; padding: 12px; border: 1px solid var(--line); border-radius: 11px; background: var(--panel); }
      .ifg-revisit.changed { border-color: color-mix(in srgb, var(--danger) 60%, var(--line)); }
      .ifg-revisit.unchanged { border-color: color-mix(in srgb, var(--green) 60%, var(--line)); }
      .ifg-revisit-top { display: flex; align-items: center; gap: 9px; }
      .ifg-revisit-top > span { width: 30px; height: 30px; display: grid; place-items: center; border-radius: 50%; background: var(--panel-2); color: var(--accent); font-weight: 900; }
      .ifg-revisit-top div { display: flex; flex-direction: column; }
      .ifg-revisit strong { font-size: 11px; }
      .ifg-revisit small, .ifg-revisit p, .ifg-revisit li { color: var(--muted); font-size: 9px; }
      .ifg-revisit p { margin: 8px 0; }
      .ifg-revisit ul { margin: 8px 0; padding-left: 18px; }
      .ifg-switch-row { display: flex; justify-content: space-between; gap: 14px; align-items: center; padding: 9px 0; border-top: 1px solid var(--line); }
      .ifg-switch-row:first-of-type { border-top: 0; }
      .ifg-switch-row span { display: flex; flex-direction: column; }
      .ifg-switch-row b { font-size: 10px; }
      .ifg-switch-row small { color: var(--muted); font-size: 8px; }
      .ifg-switch-row input { accent-color: var(--accent); }
      .ifg-setting-block { margin-bottom: 12px; padding: 13px; border: 1px solid var(--line); border-radius: 11px; background: var(--panel); }
      .ifg-setting-block > strong { display: block; margin-bottom: 9px; font-size: 11px; }
      .ifg-segmented { display: grid; grid-template-columns: repeat(3,1fr); border: 1px solid var(--line); border-radius: 8px; overflow: hidden; }
      .ifg-segmented button { padding: 8px; border: 0; border-right: 1px solid var(--line); background: var(--bg); color: var(--muted); font-size: 9px; }
      .ifg-segmented button:last-child { border-right: 0; }
      .ifg-segmented button.active { background: var(--ink); color: var(--panel); }
      .ifg-stats { margin: 0; display: grid; grid-template-columns: repeat(2,1fr); gap: 8px; }
      .ifg-stats div { padding: 9px; border-radius: 8px; background: var(--bg); }
      .ifg-stats dt { color: var(--muted); font-size: 8px; }
      .ifg-stats dd { margin: 3px 0 0; font-family: Georgia, "Times New Roman", serif; font-size: 16px; }
      .ifg-callout { padding: 13px; border-left: 4px solid var(--green); background: color-mix(in srgb, var(--green) 9%, var(--panel)); }
      .ifg-callout strong { font-size: 11px; }
      .ifg-callout p { margin: 6px 0 0; color: var(--muted); font-size: 10px; }
      .ifg-setting-actions { display: flex; gap: 8px; margin-top: 12px; }
      .ifg-footer { display: flex; align-items: center; justify-content: space-between; padding: 9px 14px; background: var(--panel); border-top: 1px solid var(--line); color: var(--muted); font-size: 9px; }
      .ifg-footer span { display: flex; align-items: center; gap: 6px; }
      .ifg-footer i { width: 7px; height: 7px; border-radius: 50%; background: var(--line); }
      .ifg-footer i.lit { background: var(--green); box-shadow: 0 0 0 3px color-mix(in srgb, var(--green) 20%, transparent); }
      .ifg-toast { pointer-events: none; position: fixed; left: 50%; bottom: 24px; transform: translate(-50%, 16px); max-width: min(420px, calc(100vw - 32px)); padding: 11px 14px; border: 1px solid var(--line); border-radius: 9px; background: var(--ink); color: var(--panel); box-shadow: var(--shadow); font-size: 11px; opacity: 0; transition: opacity .18s ease, transform .18s ease; }
      .ifg-toast.show { opacity: 1; transform: translate(-50%, 0); }
      .ifg-active-expedition-slot { min-height: 0; background: var(--panel); }
      .ifg-active-expedition-slot:empty { display: block; height: 0; overflow: hidden; }
      .ifg-active-expedition { width: 100%; display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; padding: 9px 16px; border: 0; border-bottom: 1px solid var(--line); background: color-mix(in srgb, var(--accent-2) 10%, var(--panel)); color: var(--ink); text-align: left; }
      .ifg-active-expedition span { grid-row: 1 / 3; align-self: center; padding: 4px 6px; border-radius: 5px; background: var(--accent-2); color: var(--panel); font-size: 7px; font-weight: 900; letter-spacing: .08em; writing-mode: vertical-rl; }
      .ifg-active-expedition strong { font-family: Georgia, "Times New Roman", serif; font-size: 12px; }
      .ifg-active-expedition small { color: var(--muted); font-size: 8px; }
      .ifg-expedition-capture { display: grid; grid-template-columns: auto 1fr auto; gap: 8px; align-items: center; margin-bottom: 10px; padding: 9px 10px; border: 1px solid color-mix(in srgb, var(--accent-2) 50%, var(--line)); border-radius: 9px; background: color-mix(in srgb, var(--accent-2) 8%, var(--panel)); }
      .ifg-expedition-capture span { color: var(--muted); font-size: 8px; text-transform: uppercase; letter-spacing: .08em; }
      .ifg-expedition-capture strong { font-size: 10px; }
      .ifg-expedition-capture button { border: 0; background: transparent; color: var(--accent-2); font-size: 9px; font-weight: 800; }
      .ifg-expedition-invite { width: 100%; display: flex; gap: 10px; align-items: center; margin-bottom: 10px; padding: 11px; border: 1px dashed var(--line); border-radius: 10px; background: var(--panel); color: var(--ink); text-align: left; }
      .ifg-expedition-invite > span { width: 28px; height: 28px; display: grid; place-items: center; border-radius: 50%; background: var(--panel-2); color: var(--accent-2); font-size: 17px; }
      .ifg-expedition-invite div { display: flex; flex-direction: column; }
      .ifg-expedition-invite strong { font-size: 10px; }
      .ifg-expedition-invite small { color: var(--muted); font-size: 8px; }
      .ifg-expedition-field { margin: 11px 12px 0; padding: 1px 0 7px; border: 1px solid color-mix(in srgb, var(--accent-2) 35%, var(--line)); border-radius: 9px; background: color-mix(in srgb, var(--accent-2) 6%, var(--panel)); }
      .ifg-relationship-builder { margin: 10px 12px 0; padding: 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); }
      .ifg-relationship-builder > strong { font-size: 9px; }
      .ifg-existing-links { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 7px; }
      .ifg-existing-links span, .ifg-existing-links button { padding: 4px 6px; border: 0; border-radius: 999px; background: var(--panel-2); color: var(--muted); font-size: 7px; }
      .ifg-existing-links button { display: inline-flex; gap: 5px; align-items: center; }
      .ifg-existing-links button b { color: var(--danger); }
      .ifg-expedition-form { margin-bottom: 14px; padding-bottom: 4px; border: 1px solid var(--line); border-radius: 11px; overflow: hidden; background: var(--panel); }
      .ifg-expedition-form-head { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; padding: 10px 12px; border-bottom: 1px solid var(--line); background: color-mix(in srgb, var(--accent-2) 8%, var(--panel)); }
      .ifg-expedition-form-head span { color: var(--accent-2); font-size: 8px; font-weight: 900; letter-spacing: .09em; }
      .ifg-expedition-form-head strong { font-family: Georgia, "Times New Roman", serif; font-size: 12px; }
      .ifg-expedition-list { display: flex; flex-direction: column; gap: 10px; }
      .ifg-expedition-card { padding: 13px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); }
      .ifg-expedition-card.active { border-color: color-mix(in srgb, var(--accent-2) 65%, var(--line)); box-shadow: inset 3px 0 0 var(--accent-2); }
      .ifg-expedition-card-top { display: flex; justify-content: space-between; color: var(--muted); font-size: 8px; letter-spacing: .08em; }
      .ifg-expedition-card-top span { color: var(--accent-2); font-weight: 900; }
      .ifg-expedition-card h3 { margin: 7px 0 4px; font-family: Georgia, "Times New Roman", serif; font-size: 17px; }
      .ifg-expedition-question { margin: 0 0 10px; color: var(--ink); font-size: 10px; }
      .ifg-expedition-metrics { display: grid; grid-template-columns: repeat(3,1fr); gap: 6px; }
      .ifg-expedition-metrics span { padding: 7px; border-radius: 7px; background: var(--bg); color: var(--muted); font-size: 7px; text-align: center; }
      .ifg-expedition-metrics b { display: block; color: var(--ink); font-family: Georgia, "Times New Roman", serif; font-size: 14px; }
      .ifg-trail { margin-top: 10px; padding-top: 9px; border-top: 1px solid var(--line); }
      .ifg-trail > strong { display: block; margin-bottom: 5px; color: var(--muted); font-size: 8px; text-transform: uppercase; letter-spacing: .08em; }
      .ifg-trail button { width: 100%; display: grid; grid-template-columns: 18px 1fr; gap: 4px; padding: 5px 0; border: 0; background: transparent; color: var(--ink); text-align: left; }
      .ifg-trail button > span { color: var(--accent); font-weight: 900; }
      .ifg-trail button div { display: flex; flex-direction: column; min-width: 0; }
      .ifg-trail button b { overflow: hidden; font-size: 9px; text-overflow: ellipsis; white-space: nowrap; }
      .ifg-trail button small { color: var(--muted); font-size: 7px; }
      .ifg-expedition-actions { flex-wrap: wrap; }
      .ifg-card-expedition { display: flex; gap: 5px; align-items: center; margin-top: 7px; color: var(--accent-2); font-size: 8px; font-weight: 800; }
      .ifg-filter-row-four { grid-template-columns: repeat(2,1fr); }
      .ifg-evidence-actions{display:grid;grid-template-columns:repeat(2,1fr);gap:5px;padding:0 12px 8px}.ifg-evidence-actions button,.ifg-evidence-add{display:flex;align-items:center;justify-content:center;min-height:32px;padding:7px;border:1px solid var(--line);border-radius:7px;background:var(--bg);color:var(--ink);font-size:8px;text-align:center}.ifg-evidence-actions button:disabled{opacity:.4}.ifg-evidence-help{margin:0;padding:0 12px 9px;color:var(--muted);font-size:7px}.ifg-evidence-empty{margin:0 12px 10px;padding:10px;border:1px dashed var(--line);border-radius:8px;color:var(--muted);font-size:8px}.ifg-evidence-list{display:flex;flex-direction:column;gap:5px;padding:0 12px 10px}.ifg-evidence-record{display:grid;grid-template-columns:46px 1fr auto;gap:8px;align-items:center;padding:7px;border:1px solid var(--line);border-radius:8px;background:var(--bg)}.ifg-evidence-preview{width:46px;height:38px;display:grid;place-items:center;border-radius:6px;background:var(--panel);overflow:hidden}.ifg-evidence-preview img{width:100%;height:100%;object-fit:cover}.ifg-evidence-preview span{color:var(--accent);font:700 17px/1 Georgia,serif}.ifg-evidence-copy{display:flex;min-width:0;flex-direction:column}.ifg-evidence-copy strong{overflow:hidden;font-size:9px;text-overflow:ellipsis;white-space:nowrap}.ifg-evidence-copy small,.ifg-evidence-copy em,.ifg-evidence-copy code{overflow:hidden;color:var(--muted);font-size:7px;font-style:normal;text-overflow:ellipsis;white-space:nowrap}.ifg-evidence-record-actions{display:flex;flex-direction:column;gap:3px}.ifg-evidence-record-actions button{width:34px;padding:3px;border:0;border-radius:5px;background:var(--panel);color:var(--muted);font-size:7px}.ifg-archive-reference{margin:0 12px 12px;padding:9px;border:1px solid var(--line);border-radius:8px;background:var(--panel)}.ifg-archive-reference .ifg-field{padding:0}.ifg-card-evidence-icon{width:46px;height:34px;display:grid;place-items:center;border:1px solid var(--line);border-radius:5px;background:var(--bg);color:var(--accent);font-size:16px}.ifg-validation{margin:10px 0;padding:11px;border:1px solid var(--line);border-radius:9px;background:var(--panel)}.ifg-validation.ok{border-color:color-mix(in srgb,var(--green) 60%,var(--line))}.ifg-validation.warn{border-color:color-mix(in srgb,var(--danger) 60%,var(--line))}.ifg-validation strong{font-size:10px}.ifg-validation p{margin:4px 0 0;color:var(--muted);font-size:8px}.ifg-validation details{margin-top:8px}.ifg-validation summary{cursor:pointer;color:var(--accent-2);font-size:8px;font-weight:800}.ifg-validation ol{max-height:180px;overflow:auto;margin:7px 0 0;padding-left:20px;color:var(--muted);font-size:8px}.ifg-validation li{margin:4px 0}.ifg-release-block dd{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ifg-setting-actions{flex-wrap:wrap}
      .ifg-anchor-panel{display:flex;justify-content:space-between;gap:10px;align-items:center;margin:11px 12px 0;padding:10px;border:1px solid var(--line);border-radius:9px;background:var(--panel)}.ifg-anchor-panel>div:first-child{display:flex;min-width:0;flex-direction:column}.ifg-anchor-panel span{color:var(--accent-2);font-size:7px;font-weight:900;letter-spacing:.08em}.ifg-anchor-panel strong{font-size:10px}.ifg-anchor-panel small{color:var(--muted);font-size:7px}.ifg-anchor-panel.orphaned{border-color:color-mix(in srgb,var(--danger) 65%,var(--line));background:color-mix(in srgb,var(--danger) 6%,var(--panel))}.ifg-anchor-panel.restored{border-color:color-mix(in srgb,var(--green) 55%,var(--line))}.ifg-badges .anchor-restored{color:var(--green)}.ifg-badges .anchor-orphaned{color:var(--danger)}.ifg-badges .anchor-unchecked{color:var(--accent-2)}
      .ifg-action-grid .ifg-action-card:last-child:nth-child(odd) { grid-column: 1 / -1; }
      .ifg-lens-intro { display:flex;gap:10px;padding:12px;margin-bottom:10px;border:1px solid color-mix(in srgb,var(--green) 45%,var(--line));border-radius:11px;background:color-mix(in srgb,var(--green) 7%,var(--panel)); }
      .ifg-lens-intro > span { flex:0 0 32px;width:32px;height:32px;display:grid;place-items:center;border-radius:50%;background:var(--green);color:var(--panel);font-size:18px; }
      .ifg-lens-intro strong { font-size:11px; }.ifg-lens-intro p { margin:4px 0 0;color:var(--muted);font-size:9px; }
      .ifg-lens-controls { padding:12px;margin-bottom:10px;border:1px solid var(--line);border-radius:11px;background:var(--panel); }
      .ifg-lens-layer-grid { display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:10px 0; }
      .ifg-lens-layer-grid.easy .ifg-lens-layer-toggle:nth-child(n+5){display:none}.ifg-lens-layer-toggle{position:relative;display:grid;grid-template-columns:14px 1fr;gap:0 7px;padding:8px;border:1px solid var(--line);border-radius:8px;background:var(--bg);cursor:pointer}.ifg-lens-layer-toggle input{position:absolute;opacity:0}.ifg-lens-layer-toggle>span{grid-row:1/3;width:10px;height:10px;margin-top:2px;border-radius:50%;background:var(--line)}.ifg-lens-layer-toggle input:checked+span{background:var(--lens-color);box-shadow:0 0 0 3px color-mix(in srgb,var(--lens-color) 18%,transparent)}.ifg-lens-layer-toggle b{font-size:9px}.ifg-lens-layer-toggle small{color:var(--muted);font-size:7px;line-height:1.3}
      .ifg-range-row{display:grid;grid-template-columns:auto 1fr auto;gap:8px;align-items:center;padding:9px 0;border-top:1px solid var(--line);font-size:9px}.ifg-range-row input{padding:0;accent-color:var(--accent)}.ifg-range-row b{color:var(--muted);font-size:8px}
      .ifg-survey-card{padding:12px;margin-bottom:10px;border:1px solid var(--line);border-radius:11px;background:var(--panel)}.ifg-survey-head{display:flex;justify-content:space-between;gap:8px}.ifg-survey-head div{display:flex;flex-direction:column}.ifg-survey-head span{color:var(--accent);font-size:8px;font-weight:900;letter-spacing:.09em}.ifg-survey-head strong{font-size:10px}.ifg-survey-head small{color:var(--muted);font-size:7px}.ifg-survey-metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin-top:9px}.ifg-survey-metrics span{padding:7px 4px;border-radius:7px;background:var(--bg);color:var(--muted);font-size:7px;text-align:center}.ifg-survey-metrics b{display:block;color:var(--ink);font:700 14px/1 Georgia,serif}
      .ifg-lens-inspector{padding:13px;margin-bottom:10px;border:1px solid color-mix(in srgb,var(--accent) 55%,var(--line));border-radius:11px;background:var(--panel)}.ifg-lens-inspector h3{margin:7px 0 4px;font:700 17px/1.2 Georgia,serif}.ifg-lens-inspector p{font-size:10px}.ifg-lens-inspector dl{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin:10px 0}.ifg-lens-inspector dl div{padding:7px;border-radius:7px;background:var(--bg)}.ifg-lens-inspector dt{color:var(--muted);font-size:7px}.ifg-lens-inspector dd{margin:2px 0 0;font-size:9px;overflow:hidden;text-overflow:ellipsis}.ifg-lens-inspector code{display:block;padding:7px;border-radius:6px;background:var(--bg);color:var(--muted);font-size:8px;overflow-wrap:anywhere}
      .ifg-lens-finding-list{display:flex;flex-direction:column;gap:4px}.ifg-lens-finding-list>button{display:grid;grid-template-columns:8px 1fr;gap:8px;padding:8px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--ink);text-align:left}.ifg-lens-finding-list>button>span{width:8px;height:100%;min-height:28px;border-radius:4px;background:var(--lens-color)}.ifg-lens-finding-list div{display:flex;min-width:0;flex-direction:column}.ifg-lens-finding-list b{font-size:9px}.ifg-lens-finding-list small{color:var(--muted);font-size:7px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .ifg-batch-bar{display:grid;grid-template-columns:auto 1fr minmax(110px,1fr) auto;gap:6px;align-items:center;margin:8px 0;padding:8px;border:1px solid var(--line);border-radius:9px;background:var(--panel)}.ifg-batch-bar label{display:flex;gap:5px;align-items:center;font-size:8px}.ifg-batch-bar input{width:auto}.ifg-batch-bar strong{font-size:8px;color:var(--accent-2)}.ifg-batch-bar select,.ifg-batch-bar button{min-height:28px;padding:5px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--ink);font-size:8px}.ifg-card-select{display:grid;place-items:center}.ifg-card-select input{width:auto}.ifg-specimen-card.selected{border-color:var(--accent);box-shadow:inset 3px 0 0 var(--accent)}
      .ifg-intelligence-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-bottom:10px}.ifg-metric-card{padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--panel)}.ifg-metric-card strong{display:block;color:var(--accent);font:700 20px/1 Georgia,serif}.ifg-metric-card b{display:block;margin-top:4px;font-size:8px}.ifg-metric-card small{display:block;margin-top:2px;color:var(--muted);font-size:7px}.ifg-collection-panels,.ifg-review-queues{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px}.ifg-collection-panel,.ifg-review-queue,.ifg-duplicate-panel{padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--panel)}.ifg-panel-title{display:flex;justify-content:space-between;align-items:center;margin-bottom:7px}.ifg-panel-title strong{font-size:9px}.ifg-panel-title span{color:var(--muted);font-size:8px}.ifg-count-row{display:flex;justify-content:space-between;padding:4px 0;border-top:1px solid color-mix(in srgb,var(--line) 55%,transparent);font-size:8px}.ifg-review-queue>button{width:100%;display:flex;flex-direction:column;padding:6px 0;border:0;border-top:1px solid color-mix(in srgb,var(--line) 55%,transparent);background:transparent;color:var(--ink);text-align:left}.ifg-review-queue>button b{font-size:8px}.ifg-review-queue>button small{color:var(--muted);font-size:7px}.ifg-duplicate-group{display:flex;flex-wrap:wrap;gap:4px;padding:6px 0;border-top:1px solid var(--line)}.ifg-duplicate-group>span{width:100%;color:var(--muted);font-size:7px}.ifg-duplicate-group button{padding:4px 6px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--ink);font-size:7px}.ifg-taxonomy-builder{display:grid;grid-template-columns:1fr 1.4fr auto;gap:5px;margin-top:8px}.ifg-taxonomy-builder select,.ifg-taxonomy-builder input,.ifg-taxonomy-builder button{min-height:30px;padding:5px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--ink);font-size:8px}.ifg-taxonomy-groups{display:flex;flex-direction:column;gap:6px;margin-top:8px}.ifg-taxonomy-groups>div{display:flex;flex-wrap:wrap;gap:4px}.ifg-taxonomy-groups b{width:100%;font-size:8px}.ifg-taxonomy-groups button{padding:4px 6px;border:1px solid var(--line);border-radius:999px;background:var(--bg);color:var(--ink);font-size:7px}.ifg-setting-note{margin:3px 0;color:var(--muted);font-size:8px}
      .ifg-pager{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:8px 0;padding:7px;border:1px solid var(--line);border-radius:8px;background:var(--panel)}.ifg-pager span{color:var(--muted);font-size:8px}.ifg-pager button{padding:5px 8px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--ink);font-size:8px}.ifg-pager button:disabled{opacity:.4}.ifg-restore-list{display:flex;flex-direction:column;gap:5px;margin-top:8px}.ifg-restore-list>div{display:grid;grid-template-columns:1fr auto auto;gap:5px;align-items:center;padding:7px;border:1px solid var(--line);border-radius:7px;background:var(--bg)}.ifg-restore-list span{display:flex;min-width:0;flex-direction:column}.ifg-restore-list b{font-size:8px}.ifg-restore-list small{color:var(--muted);font-size:7px}.ifg-restore-list button{padding:4px 6px;border:1px solid var(--line);border-radius:5px;background:var(--panel);color:var(--ink);font-size:7px}
      .ifg-shell{font-size:calc(10px * var(--ifg-text-scale,1))}.ifg-mode-chip{padding:5px 7px;border:1px solid var(--line);border-radius:999px;background:var(--bg);color:var(--accent-2);font-size:7px;font-weight:900;letter-spacing:.08em}.workspace-easy .ifg-nav{grid-template-columns:repeat(4,1fr)}.workspace-easy .ifg-advanced-nav,.workspace-easy [data-action="capture-page"],.workspace-easy [data-action="habitat-lens"]{display:none!important}.workspace-easy .ifg-action-grid{grid-template-columns:repeat(3,1fr)}.workspace-easy .ifg-action-card{min-height:76px}.ifg-easy-evidence{margin:10px 0;border:1px solid var(--line);border-radius:10px;background:var(--panel)}.ifg-easy-evidence>summary{padding:10px;color:var(--muted);font-size:9px;font-weight:800;cursor:pointer}.ifg-easy-evidence .ifg-evidence-block{border:0;margin:0}.reduce-motion *{scroll-behavior:auto!important;animation:none!important;transition:none!important}
      .ifg-modal-backdrop{position:fixed;inset:0;z-index:30;display:grid;place-items:center;padding:20px;background:rgba(10,12,10,.66);backdrop-filter:blur(8px);pointer-events:auto}.ifg-onboarding,.ifg-command-palette{width:min(430px,calc(100vw - 28px));max-height:min(690px,calc(100vh - 28px));overflow:auto;padding:24px;border:1px solid var(--line);border-radius:18px;background:var(--panel);color:var(--ink);box-shadow:0 24px 70px rgba(0,0,0,.35)}.ifg-onboarding-symbol{width:54px;height:54px;display:grid;place-items:center;margin-bottom:16px;border-radius:50%;background:var(--accent);color:#fff;font:700 28px/1 Georgia,serif}.ifg-onboarding h2{margin:7px 0 10px;font:700 29px/1.05 Georgia,serif}.ifg-onboarding p{color:var(--muted);font-size:11px}.ifg-onboarding-steps{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin:18px 0}.ifg-onboarding-steps span{padding:10px;border:1px solid var(--line);border-radius:9px;background:var(--bg);font-size:9px;text-align:center}.ifg-onboarding-steps b{display:block;margin:auto auto 5px;width:22px;height:22px;line-height:22px;border-radius:50%;background:var(--accent-2);color:#fff}.ifg-onboarding-actions{display:flex;flex-direction:column;gap:7px}
      .ifg-command-palette{padding:0;overflow:hidden}.ifg-command-head{display:grid;grid-template-columns:1fr auto;gap:8px;padding:12px;border-bottom:1px solid var(--line)}.ifg-command-head input{padding:11px;border:1px solid var(--line);border-radius:9px;background:var(--bg);color:var(--ink);font-size:11px}.ifg-command-head button{width:36px;border:1px solid var(--line);border-radius:9px;background:var(--bg);color:var(--ink)}.ifg-command-list{max-height:430px;overflow:auto;padding:7px}.ifg-command-list>button{width:100%;display:grid;grid-template-columns:30px 1fr;gap:1px 8px;padding:10px;border:0;border-radius:9px;background:transparent;color:var(--ink);text-align:left}.ifg-command-list>button:hover,.ifg-command-list>button:focus{background:var(--bg);outline:2px solid var(--accent)}.ifg-command-list>button span{grid-row:1/3;display:grid;place-items:center;color:var(--accent);font-size:18px}.ifg-command-list b{font-size:10px}.ifg-command-list small{color:var(--muted);font-size:8px}.ifg-command-palette footer{padding:8px 12px;border-top:1px solid var(--line);color:var(--muted);font-size:7px}.ifg-undo-bar{position:fixed;right:18px;bottom:18px;z-index:35;display:grid;grid-template-columns:1fr auto auto;gap:9px;align-items:center;width:min(380px,calc(100vw - 36px));padding:11px;border:1px solid var(--line);border-radius:11px;background:var(--panel);box-shadow:0 15px 45px rgba(0,0,0,.3);pointer-events:auto}.ifg-undo-bar span{display:flex;flex-direction:column}.ifg-undo-bar b{font-size:9px}.ifg-undo-bar small{color:var(--muted);font-size:7px}.ifg-undo-bar button{padding:6px 8px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--ink);font-size:8px}
      @media (max-width: 560px) {
        .ifg-drawer { width: calc(100vw - 12px); }
        .cabinet-mode .ifg-drawer { width: 100vw; }
        .ifg-filter-row-wide { grid-template-columns: 1fr; }
        .cabinet-mode .ifg-archive-section .ifg-card-list { grid-template-columns: 1fr; }
        .is-open .ifg-tab { right: calc(100vw - 12px); }
        .ifg-header { padding-top: max(16px, env(safe-area-inset-top)); }
        .ifg-mode-chip { display:none; }
        .workspace-easy .ifg-action-grid { grid-template-columns:1fr 1fr; }
        .ifg-intelligence-grid,.ifg-collection-panels,.ifg-review-queues { grid-template-columns:1fr; }
        .ifg-batch-bar { grid-template-columns:1fr 1fr; }
        .ifg-onboarding,.ifg-command-palette { max-height:calc(100vh - 20px); }
      }
      @media (prefers-reduced-motion: reduce) {
        .ifg-drawer, .ifg-tab, .ifg-toast { transition: none; }
      }
    `;
  }
})();

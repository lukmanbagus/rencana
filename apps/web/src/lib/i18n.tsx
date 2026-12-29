import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type Locale = 'en' | 'id';

const STORAGE_KEY = 'rencana_locale';

const DICT = {
  en: {
    // Navigation & Shell
    'nav.inbox': 'Inbox',
    'nav.workItems': 'Work items',
    'nav.members': 'Members',
    'nav.agents': 'Agents',
    'nav.settings': 'Settings',
    'nav.projects': 'Projects',
    'nav.navigation': 'Navigation',
    'nav.searchPlaceholder': 'Search...',
    'nav.light': 'Light',
    'nav.dark': 'Dark',
    'nav.language': 'Language',
    'nav.newWorkspaceOption': '+ New Workspace...',
    'nav.editWorkspace': 'Edit Workspace',
    'nav.newWorkspace': 'New Workspace',
    'nav.deleteWorkspace': 'Delete Workspace',
    'nav.editProfile': 'Edit Profile',
    'nav.signOut': 'Sign out',
    'nav.rename': 'Rename',
    'nav.remove': 'Remove',
    'nav.projectColor': 'Project color',
    'nav.customColor': 'Custom color',

    // Header & Views
    'view.kanban': 'Kanban',
    'view.table': 'Table',
    'view.timeline': 'Timeline',
    'view.calendar': 'Calendar',
    'header.allPriorities': 'All priorities',
    'header.newWorkItem': 'Work item',
    'header.newShort': 'New',
    'header.clearFilter': 'Clear filter',

    // Common buttons & labels
    'common.cancel': 'Cancel',
    'common.save': 'Save',
    'common.saving': 'Saving...',
    'common.close': 'Close',
    'common.delete': 'Delete',
    'common.deleting': 'Deleting...',
    'common.edit': 'Edit',
    'common.add': 'Add',
    'common.copy': 'Copy',
    'common.copied': 'Copied',
    'common.refresh': 'Refresh',
    'common.today': 'Today',
    'common.unassigned': 'Unassigned',
    'common.none': 'None',
    'common.active': 'Active',
    'common.inactive': 'Inactive',
    'common.all': 'All',
    'common.unread': 'Unread',

    // Workspaces & Projects Modals
    'ws.createTitle': 'Create New Workspace',
    'ws.createDesc': 'Unlimited workspaces, projects, issues, and members.',
    'ws.nameLabel': 'Workspace name',
    'ws.slugLabel': 'Workspace slug',
    'ws.timezoneLabel': 'Timezone',
    'ws.createBtn': 'Create Workspace',
    'ws.editTitle': 'Edit Workspace',
    'ws.saveChanges': 'Save Changes',
    'ws.deleteTitle': 'Delete Workspace',
    'ws.deleteWarn': 'This will permanently delete this workspace along with all projects, work items, comments, attachments, members, and AI agents inside it. This action cannot be undone.',
    'ws.typeToConfirm': 'Type the workspace name to confirm',
    'ws.noWorkspace': 'No workspace yet',
    'ws.noProjects': 'No projects yet',
    'proj.createTitle': 'Create Project',
    'proj.createBtn': 'Create Project',

    // Kanban / Table / Timeline / Calendar
    'board.addWorkItem': 'Add work item',
    'board.noWorkItems': 'No work items',
    'board.dropToMove': 'Drop to move here',
    'table.id': 'ID',
    'table.title': 'Title',
    'table.priority': 'Priority',
    'table.labels': 'Labels',
    'table.start': 'Start',
    'table.due': 'Due',
    'table.assignee': 'Assignee',
    'timeline.scheduled': 'scheduled',
    'timeline.unscheduled': 'Unscheduled',
    'timeline.empty': 'Add start or due dates to work items to visualize them on the timeline.',
    'calendar.noDueDate': 'No due date',
    'calendar.allScheduled': 'All work items are scheduled.',

    // Create Issue & Issue Detail
    'issue.newTitle': 'New Work Item',
    'issue.titlePlaceholder': 'Issue title...',
    'issue.description': 'Description',
    'issue.descPlaceholder': 'Description (Markdown supported)...',
    'issue.createAnother': 'Create another after saving',
    'issue.createTask': 'Create Task',
    'issue.creating': 'Creating...',
    'issue.back': 'Back',
    'issue.attachFile': 'Attach file',
    'issue.uploading': 'Uploading...',
    'issue.attachments': 'Attachments',
    'issue.subtasks': 'Subtasks',
    'issue.addSubtask': 'Add a subtask...',
    'issue.comments': 'Comments',
    'issue.activity': 'Activity',
    'issue.agentRuns': 'Agent runs',
    'issue.properties': 'Properties',
    'issue.state': 'State',
    'issue.priority': 'Priority',
    'issue.assignee': 'Assignee',
    'issue.delegate': 'Delegate (AI)',
    'issue.startDate': 'Start date',
    'issue.dueDate': 'Due date',
    'issue.estimate': 'Estimate (hrs)',
    'issue.labels': 'Labels',
    'issue.saveDesc': 'Save description',
    'issue.send': 'Send',
    'issue.noDesc': 'No description yet. Click to add rich text or generate with AI...',
    'issue.showMore': 'Show more',
    'issue.showLess': 'Show less',
    'issue.readMode': 'Read mode',
    'reader.title': 'Reading Mode',
    'reader.play': 'Auto-slide',
    'reader.pause': 'Pause',
    'reader.restart': 'Restart',
    'reader.speed': 'Speed',
    'reader.backToTop': 'Back to top',
    'reader.textSize': 'Text size',
    'reader.endReached': 'Reached end',
    'reader.shortcutHint': 'Space play/pause · ↑↓ speed · ESC close',

    // AI Description Generator
    'ai.generateWithAi': 'Generate with AI',
    'ai.pastedBadge': 'Description applied',
    'ai.panelTitle': 'AI Description Generator',
    'ai.notConnected': 'AI is not connected yet. Connect an API Agent or Local Agent CLI in Agents.',
    'ai.connectAi': 'Connect AI',
    'ai.includeExisting': 'Include current description as context',
    'ai.hintShortcut': 'AI follows your custom prompt closely',
    'ai.generate': 'Generate',
    'ai.regenerate': 'Regenerate',
    'ai.generating': 'Generating...',
    'ai.previewTitle': 'AI Output Preview',
    'ai.appendBelow': 'Append below',
    'ai.applyToDesc': 'Apply to description',

    // Inbox & Members
    'inbox.title': 'Inbox',
    'inbox.markAllRead': 'Mark all read',
    'inbox.recent': 'Recent Notifications',
    'inbox.emptyAll': 'All caught up',
    'inbox.emptyUnread': 'No unread notifications',
    'inbox.emptyDesc': 'Mentions, assignments, and due-date reminders will appear here.',
    'members.title': 'Members',
    'members.inviteTitle': 'Invite Member',
    'members.inviteDesc': 'One-time invite link, valid for 7 days.',
    'members.sendInvite': 'Send Invitation',
    'members.pending': 'Pending Invitations',
    'members.removeTitle': 'Remove Member',
    'members.removeBtn': 'Remove member',
    'members.removing': 'Removing...',
    'members.removePreserveNote': 'Work items created by or assigned to this member, including all their comments and activity history, will remain intact and will not be deleted.',
    'members.removedToast': 'Member removed. Their work items and comments were preserved.',
    'members.former': 'Former member',

    // Agents & AI Connection
    'agents.title': 'AI Agents & Connections',
    'agents.subtitle': 'Connect an API Agent or Local Agent CLI for AI generation, and manage your MCP Server.',
    'agents.tabConnection': 'AI Provider & CLI',
    'agents.tabAgents': 'Agents & MCP',
    'agents.createAgent': 'Create agent',
    'agents.providerTitle': 'AI Provider & Local Agent CLI',
    'agents.providerSubtitle': 'Powers AI Description Generator on Work Items using either a cloud/HTTP API Agent or a Local Agent CLI.',
    'agents.modeApiTitle': 'API Agent (HTTP / Cloud / Ollama)',
    'agents.modeApiDesc': 'Connect OpenAI, Anthropic, Google Gemini, OpenRouter, Ollama, or any OpenAI-compatible API endpoint.',
    'agents.modeCliTitle': 'Local Agent CLI (Bridge)',
    'agents.modeCliDesc': 'Run a local CLI on your machine (Claude Code, Codex CLI, Gemini CLI, OpenCode, Ollama, or custom command).',
    'agents.providerPreset': 'Provider Preset',
    'agents.baseUrl': 'API Base URL',
    'agents.model': 'Model',
    'agents.fetchModels': 'Fetch models',
    'agents.fetchingModels': 'Fetching...',
    'agents.modelsFound': 'models available',
    'agents.modelManualHint': 'Pick from fetched models or type any model ID manually',
    'agents.apiKey': 'API Key',
    'agents.encryptedD1': 'encrypted AES-GCM in D1',
    'agents.defaultPrompt': 'Default Description Prompt',
    'agents.defaultPromptHint': 'optional — can always be overridden per work item',
    'agents.testApi': 'Test API Connection',
    'agents.testCli': 'Detect & Test Local CLI',
    'agents.testing': 'Testing...',
    'agents.saveConnection': 'Save AI Connection',
    'agents.mcpTitle': 'Remote MCP Server (Streamable HTTP)',
    'agents.mcpSubtitle': 'Connect your local Agent CLI to Rencana so agents can read/create work items, comment, and report runs.',

    // Settings & System Health
    'settings.title': 'Settings',
    'settings.tabProfile': 'Profile & Security',
    'settings.tabEmail': 'Email Delivery',
    'settings.tabHealth': 'System Health',
    'settings.languageTitle': 'Interface Language',
    'settings.languageDesc': 'Choose between English (default) and Bahasa Indonesia.',
    'settings.themeLight': 'Light mode',
    'settings.themeDark': 'Dark mode',
    'health.checking': 'Checking Cloudflare services...',
    'health.operational': 'All Cloudflare systems operational',
    'health.degraded': 'System degraded — inspect services below',
    'health.cfServices': 'Cloudflare Services',
    'health.emailProvider': 'Email & SMTP Delivery Provider',
    'health.configureEmail': 'Configure Email',

    // Timezone picker
    'tz.searchPlaceholder': 'Search city, region, or UTC offset (e.g. Jakarta, +07:00)...',
    'tz.useLocal': 'Use local',
    'tz.noMatch': 'No matching timezone found.',

    // Command Palette
    'cmd.placeholder': 'Search issues by title or key, or pick an action...',
    'cmd.quickActions': 'Quick actions',
    'cmd.noMatch': 'No matching work items found.',
  },
  id: {
    // Navigation & Shell
    'nav.inbox': 'Kotak Masuk',
    'nav.workItems': 'Work item',
    'nav.members': 'Anggota',
    'nav.agents': 'Agen AI',
    'nav.settings': 'Pengaturan',
    'nav.projects': 'Proyek',
    'nav.navigation': 'Navigasi',
    'nav.searchPlaceholder': 'Cari...',
    'nav.light': 'Terang',
    'nav.dark': 'Gelap',
    'nav.language': 'Bahasa',
    'nav.newWorkspaceOption': '+ Workspace Baru...',
    'nav.editWorkspace': 'Edit Workspace',
    'nav.newWorkspace': 'Workspace Baru',
    'nav.deleteWorkspace': 'Hapus Workspace',
    'nav.editProfile': 'Edit Profil',
    'nav.signOut': 'Keluar',
    'nav.rename': 'Ubah Nama',
    'nav.remove': 'Hapus',
    'nav.projectColor': 'Warna proyek',
    'nav.customColor': 'Warna kustom',

    // Header & Views
    'view.kanban': 'Kanban',
    'view.table': 'Tabel',
    'view.timeline': 'Linimasa',
    'view.calendar': 'Kalender',
    'header.allPriorities': 'Semua prioritas',
    'header.newWorkItem': 'Work item',
    'header.newShort': 'Baru',
    'header.clearFilter': 'Hapus filter',

    // Common buttons & labels
    'common.cancel': 'Batal',
    'common.save': 'Simpan',
    'common.saving': 'Menyimpan...',
    'common.close': 'Tutup',
    'common.delete': 'Hapus',
    'common.deleting': 'Menghapus...',
    'common.edit': 'Edit',
    'common.add': 'Tambah',
    'common.copy': 'Salin',
    'common.copied': 'Tersalin',
    'common.refresh': 'Muat ulang',
    'common.today': 'Hari ini',
    'common.unassigned': 'Belum ditugaskan',
    'common.none': 'Tidak ada',
    'common.active': 'Aktif',
    'common.inactive': 'Nonaktif',
    'common.all': 'Semua',
    'common.unread': 'Belum dibaca',

    // Workspaces & Projects Modals
    'ws.createTitle': 'Buat Workspace Baru',
    'ws.createDesc': 'Workspace, proyek, work item, dan anggota tanpa batas.',
    'ws.nameLabel': 'Nama workspace',
    'ws.slugLabel': 'Slug workspace',
    'ws.timezoneLabel': 'Zona waktu',
    'ws.createBtn': 'Buat Workspace',
    'ws.editTitle': 'Edit Workspace',
    'ws.saveChanges': 'Simpan Perubahan',
    'ws.deleteTitle': 'Hapus Workspace',
    'ws.deleteWarn': 'Tindakan ini akan menghapus permanen workspace beserta seluruh proyek, work item, komentar, lampiran, anggota, dan agen AI di dalamnya. Tidak dapat dibatalkan.',
    'ws.typeToConfirm': 'Ketik nama workspace untuk konfirmasi',
    'ws.noWorkspace': 'Belum ada workspace',
    'ws.noProjects': 'Belum ada proyek',
    'proj.createTitle': 'Buat Proyek',
    'proj.createBtn': 'Buat Proyek',

    // Kanban / Table / Timeline / Calendar
    'board.addWorkItem': 'Tambah work item',
    'board.noWorkItems': 'Belum ada work item',
    'board.dropToMove': 'Lepas untuk memindahkan ke sini',
    'table.id': 'ID',
    'table.title': 'Judul',
    'table.priority': 'Prioritas',
    'table.labels': 'Label',
    'table.start': 'Mulai',
    'table.due': 'Tenggat',
    'table.assignee': 'Penanggung jawab',
    'timeline.scheduled': 'terjadwal',
    'timeline.unscheduled': 'Belum terjadwal',
    'timeline.empty': 'Tambahkan tanggal mulai atau tenggat pada work item untuk menampilkannya di linimasa.',
    'calendar.noDueDate': 'Tanpa tenggat',
    'calendar.allScheduled': 'Semua work item sudah terjadwal.',

    // Create Issue & Issue Detail
    'issue.newTitle': 'Work Item Baru',
    'issue.titlePlaceholder': 'Judul work item...',
    'issue.description': 'Deskripsi',
    'issue.descPlaceholder': 'Deskripsi (mendukung Markdown)...',
    'issue.createAnother': 'Buat lagi setelah disimpan',
    'issue.createTask': 'Buat Work Item',
    'issue.creating': 'Membuat...',
    'issue.back': 'Kembali',
    'issue.attachFile': 'Lampirkan file',
    'issue.uploading': 'Mengunggah...',
    'issue.attachments': 'Lampiran',
    'issue.subtasks': 'Subtugas',
    'issue.addSubtask': 'Tambah subtugas...',
    'issue.comments': 'Komentar',
    'issue.activity': 'Aktivitas',
    'issue.agentRuns': 'Eksekusi agen',
    'issue.properties': 'Properti',
    'issue.state': 'Status',
    'issue.priority': 'Prioritas',
    'issue.assignee': 'Penanggung jawab',
    'issue.delegate': 'Delegasi (AI)',
    'issue.startDate': 'Tanggal mulai',
    'issue.dueDate': 'Tenggat waktu',
    'issue.estimate': 'Estimasi (jam)',
    'issue.labels': 'Label',
    'issue.saveDesc': 'Simpan deskripsi',
    'issue.send': 'Kirim',
    'issue.noDesc': 'Belum ada deskripsi. Klik untuk menulis atau generate dengan AI...',
    'issue.showMore': 'Selengkapnya',
    'issue.showLess': 'Lebih sedikit',
    'issue.readMode': 'Mode baca',
    'reader.title': 'Mode Baca',
    'reader.play': 'Auto-slide',
    'reader.pause': 'Jeda',
    'reader.restart': 'Ulangi',
    'reader.speed': 'Kecepatan',
    'reader.backToTop': 'Ke atas',
    'reader.textSize': 'Ukuran teks',
    'reader.endReached': 'Akhir dokumen',
    'reader.shortcutHint': 'Spasi mulai/jeda · ↑↓ kecepatan · ESC tutup',

    // AI Description Generator
    'ai.generateWithAi': 'Generate dengan AI',
    'ai.pastedBadge': 'Deskripsi ditempel',
    'ai.panelTitle': 'AI Description Generator',
    'ai.notConnected': 'AI belum terhubung. Hubungkan API Agent atau Local Agent CLI di menu Agen AI.',
    'ai.connectAi': 'Hubungkan AI',
    'ai.includeExisting': 'Sertakan deskripsi saat ini sebagai konteks',
    'ai.hintShortcut': 'AI mengikuti custom prompt Anda secara langsung',
    'ai.generate': 'Generate',
    'ai.regenerate': 'Generate ulang',
    'ai.generating': 'Membuat...',
    'ai.previewTitle': 'Pratinjau Hasil AI',
    'ai.appendBelow': 'Tambahkan di bawah',
    'ai.applyToDesc': 'Tempel ke deskripsi',

    // Inbox & Members
    'inbox.title': 'Kotak Masuk',
    'inbox.markAllRead': 'Tandai semua dibaca',
    'inbox.recent': 'Notifikasi Terbaru',
    'inbox.emptyAll': 'Semua sudah terbaca',
    'inbox.emptyUnread': 'Tidak ada notifikasi belum dibaca',
    'inbox.emptyDesc': 'Sebutan (@mention), penugasan, dan pengingat tenggat waktu akan muncul di sini.',
    'members.title': 'Anggota',
    'members.inviteTitle': 'Undang Anggota',
    'members.inviteDesc': 'Tautan undangan sekali pakai, berlaku 7 hari.',
    'members.sendInvite': 'Kirim Undangan',
    'members.pending': 'Undangan Tertunda',
    'members.removeTitle': 'Hapus Anggota',
    'members.removeBtn': 'Hapus anggota',
    'members.removing': 'Menghapus...',
    'members.removePreserveNote': 'Work item yang dibuat atau ditugaskan ke anggota ini, termasuk seluruh komentar dan riwayat aktivitasnya, akan tetap tersimpan dan tidak ikut terhapus.',
    'members.removedToast': 'Anggota dihapus. Work item dan komentarnya tetap tersimpan.',
    'members.former': 'Mantan anggota',

    // Agents & AI Connection
    'agents.title': 'Agen AI & Koneksi',
    'agents.subtitle': 'Hubungkan API Agent atau Local Agent CLI untuk generate deskripsi, serta kelola MCP Server.',
    'agents.tabConnection': 'AI Provider & CLI',
    'agents.tabAgents': 'Agen & MCP',
    'agents.createAgent': 'Buat agen',
    'agents.providerTitle': 'AI Provider & Local Agent CLI',
    'agents.providerSubtitle': 'Digunakan oleh AI Description Generator pada Work Item lewat API Agent cloud/HTTP atau Local Agent CLI.',
    'agents.modeApiTitle': 'API Agent (HTTP / Cloud / Ollama)',
    'agents.modeApiDesc': 'Hubungkan OpenAI, Anthropic, Google Gemini, OpenRouter, Ollama, atau endpoint OpenAI-compatible lainnya.',
    'agents.modeCliTitle': 'Local Agent CLI (Bridge)',
    'agents.modeCliDesc': 'Jalankan CLI lokal di mesin Anda (Claude Code, Codex CLI, Gemini CLI, OpenCode, Ollama, atau perintah kustom).',
    'agents.providerPreset': 'Preset Provider',
    'agents.baseUrl': 'API Base URL',
    'agents.model': 'Model',
    'agents.fetchModels': 'Ambil model',
    'agents.fetchingModels': 'Mengambil...',
    'agents.modelsFound': 'model tersedia',
    'agents.modelManualHint': 'Pilih dari daftar model hasil fetch atau ketik ID model secara manual',
    'agents.apiKey': 'API Key',
    'agents.encryptedD1': 'dienkripsi AES-GCM di D1',
    'agents.defaultPrompt': 'Default Prompt Deskripsi',
    'agents.defaultPromptHint': 'opsional — tetap bisa di-override per work item',
    'agents.testApi': 'Test Koneksi API',
    'agents.testCli': 'Deteksi & Test Local CLI',
    'agents.testing': 'Menguji...',
    'agents.saveConnection': 'Simpan Koneksi AI',
    'agents.mcpTitle': 'Remote MCP Server (Streamable HTTP)',
    'agents.mcpSubtitle': 'Hubungkan Agent CLI lokal ke Rencana agar agen dapat membaca/membuat issue, komentar, dan melaporkan progres.',

    // Settings & System Health
    'settings.title': 'Pengaturan',
    'settings.tabProfile': 'Profil & Keamanan',
    'settings.tabEmail': 'Pengiriman Email',
    'settings.tabHealth': 'Kesehatan Sistem',
    'settings.languageTitle': 'Bahasa Antarmuka',
    'settings.languageDesc': 'Pilih antara English (default) atau Bahasa Indonesia.',
    'settings.themeLight': 'Mode terang',
    'settings.themeDark': 'Mode gelap',
    'health.checking': 'Memeriksa layanan Cloudflare...',
    'health.operational': 'Seluruh sistem Cloudflare beroperasi normal',
    'health.degraded': 'Sistem terganggu — periksa layanan di bawah',
    'health.cfServices': 'Layanan Cloudflare',
    'health.emailProvider': 'Provider Pengiriman Email & SMTP',
    'health.configureEmail': 'Atur Email',

    // Timezone picker
    'tz.searchPlaceholder': 'Cari kota, wilayah, atau offset UTC (mis. Jakarta, +07:00)...',
    'tz.useLocal': 'Pakai lokal',
    'tz.noMatch': 'Zona waktu tidak ditemukan.',

    // Command Palette
    'cmd.placeholder': 'Cari work item berdasarkan judul/kode, atau pilih aksi...',
    'cmd.quickActions': 'Aksi cepat',
    'cmd.noMatch': 'Work item tidak ditemukan.',
  },
} as const;

export type I18nKey = keyof typeof DICT.en;

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: (key: I18nKey) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'en',
  setLocale: () => {},
  t: (k) => DICT.en[k],
});

function readStoredLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'id' || saved === 'en') return saved;
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(readStoredLocale);

  useEffect(() => {
    document.documentElement.lang = locale;
    try {
      localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // ignore
    }
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
  }, []);

  const t = useCallback(
    (key: I18nKey) => {
      return DICT[locale][key] ?? DICT.en[key];
    },
    [locale]
  );

  return <I18nContext.Provider value={{ locale, setLocale, t }}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}

export function LanguageToggle({
  size = 'sm',
  onChangeLocale,
}: {
  size?: 'xs' | 'sm';
  onChangeLocale?: (next: Locale) => void;
}) {
  const { locale, setLocale } = useI18n();

  function pick(next: Locale) {
    if (next === locale) return;
    setLocale(next);
    onChangeLocale?.(next);
  }

  return (
    <div
      role="group"
      aria-label="Language"
      className="inline-flex items-center gap-0.5 rounded-full bg-[var(--bg-canvas)] p-0.5 ring-1 ring-[var(--border-default)]/70"
    >
      {([
        ['en', 'EN'],
        ['id', 'ID'],
      ] as const).map(([code, label]) => {
        const active = locale === code;
        return (
          <button
            key={code}
            type="button"
            aria-pressed={active}
            onClick={() => pick(code)}
            className={`rencana-press rounded-full font-semibold cursor-pointer ${
              size === 'xs' ? 'px-2 py-0.5 text-[10.5px]' : 'px-2.5 py-1 text-xs'
            } ${
              active
                ? 'bg-[var(--bg-surface)] text-[var(--accent-primary-dark)] shadow-2xs ring-1 ring-[var(--border-default)]/70'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

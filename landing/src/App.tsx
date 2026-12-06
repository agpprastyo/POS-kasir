import { useState } from 'react'
import {
  ArrowRight,
  Bluetooth,
  Check,
  Clock,
  Cloud,
  Copy,
  Database,
  ExternalLink,
  Flame,
  HardDrive,
  Layers,
  Lock,
  Printer,
  Rocket,
  ShieldCheck,
  ShoppingCart,
  Store,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react'

const LIVE_DEMO_URL = 'https://app-kasir.agprastyo.com'
const REPO_URL = 'https://github.com/agpprastyo/POS-kasir'
const DEPLOY_URL = `https://deploy.workers.cloudflare.com/?url=${encodeURIComponent(`${REPO_URL}/tree/master/api`)}`

const FEATURES = [
  {
    icon: ShoppingCart,
    title: 'Kasir Cepat & Responsif',
    description:
      'Antarmuka transaksi modern dengan pencarian instan, keranjang interaktif, diskon, dan perhitungan kembalian otomatis.',
  },
  {
    icon: Printer,
    title: 'Cetak Struk Web Bluetooth',
    description:
      'Hubungkan printer thermal ESC/POS 58mm/80mm langsung dari browser tanpa perlu install aplikasi tambahan.',
  },
  {
    icon: Store,
    title: 'Manajemen Produk & Stok',
    description:
      'Kelola kategori, SKU, harga modal/jual, stok real-time, serta upload foto produk langsung ke Cloudflare R2.',
  },
  {
    icon: Users,
    title: 'Multi-Role & Kontrol Akses',
    description:
      'Pemisahan hak akses yang jelas untuk Admin, Manager, dan Cashier dengan autentikasi sesi yang aman.',
  },
  {
    icon: TrendingUp,
    title: 'Laporan Penjualan Real-Time',
    description:
      'Pantau omzet harian, margin keuntungan, produk terlaris, dan riwayat transaksi kapan saja dari perangkat apa saja.',
  },
  {
    icon: Zap,
    title: 'Performa Edge Tanpa Cold Start',
    description:
      'Berjalan di jaringan global Cloudflare Workers sehingga respon API tetap cepat bahkan di koneksi internet UMKM.',
  },
]

const ARCHITECTURE_STACK = [
  {
    icon: Flame,
    name: 'Hono',
    badge: 'API & Routing',
    color: 'text-orange-400 bg-orange-500/10 border-orange-500/20',
    description: 'Web framework ultra-ringan untuk REST API, validasi request, dan middleware autentikasi di edge.',
  },
  {
    icon: Database,
    name: 'Cloudflare D1',
    badge: 'Serverless SQLite',
    color: 'text-sky-400 bg-sky-500/10 border-sky-500/20',
    description: 'Database relasional SQLite di edge untuk menyimpan produk, transaksi, user, dan laporan penjualan.',
  },
  {
    icon: HardDrive,
    name: 'Cloudflare R2',
    badge: 'Object Storage',
    color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
    description: 'Penyimpanan foto produk dan aset struk bebas biaya egress (zero egress fee).',
  },
  {
    icon: Layers,
    name: 'Cloudflare KV',
    badge: 'Edge Cache',
    color: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
    description: 'Key-value store berkecepatan tinggi untuk caching konfigurasi toko dan session state.',
  },
  {
    icon: Cloud,
    name: 'Durable Objects',
    badge: 'Real-Time State',
    color: 'text-violet-400 bg-violet-500/10 border-violet-500/20',
    description: 'Koordinasi state real-time antar kasir dan sinkronisasi stok secara konsisten.',
  },
  {
    icon: Clock,
    name: 'Cron Triggers',
    badge: 'Scheduled Jobs',
    color: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20',
    description: 'Penjadwalan otomatis untuk rekap tutup buku harian dan pembersihan data sementara.',
  },
  {
    icon: Bluetooth,
    name: 'Web Bluetooth API',
    badge: 'Hardware Bridge',
    color: 'text-blue-400 bg-blue-500/10 border-blue-500/20',
    description: 'Komunikasi langsung dari browser ke printer thermal Bluetooth untuk cetak struk instan.',
  },
]

const DEMO_ACCOUNTS = [
  {
    role: 'Admin',
    badge: 'Full Access',
    accent: 'border-emerald-500/30 bg-emerald-500/5',
    badgeColor: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    email: 'admin@example.com',
    password: 'passwordrahasia',
    permissions: 'Kelola user, pengaturan toko, produk, stok, transaksi, dan semua laporan.',
  },
  {
    role: 'Manager',
    badge: 'Operasional',
    accent: 'border-sky-500/30 bg-sky-500/5',
    badgeColor: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    email: 'manager@example.com',
    password: 'passwordrahasia',
    permissions: 'Kelola inventaris produk, pantau stok masuk/keluar, dan lihat laporan penjualan.',
  },
  {
    role: 'Cashier',
    badge: 'Point of Sale',
    accent: 'border-amber-500/30 bg-amber-500/5',
    badgeColor: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    email: 'cashier@example.com',
    password: 'passwordrahasia',
    permissions: 'Akses layar kasir, proses pembayaran pelanggan, dan cetak struk Bluetooth.',
  },
]

const SETUP_STEPS = [
  {
    step: '01',
    title: 'Deploy ke Cloudflare',
    description:
      'Klik tombol "Deploy to Cloudflare" untuk meng-clone repository ke akun GitHub Anda dan men-deploy Worker secara otomatis.',
  },
  {
    step: '02',
    title: 'Buat Binding D1, R2 & KV',
    description:
      'Siapkan database D1, bucket R2, dan namespace KV melalui dashboard Cloudflare atau CLI Wrangler, lalu sesuaikan wrangler.jsonc.',
  },
  {
    step: '03',
    title: 'Migrasi & Seed Data Awal',
    description:
      'Jalankan skrip migrasi D1 untuk membuat tabel produk, transaksi, dan akun awal toko UMKM Anda.',
  },
  {
    step: '04',
    title: 'Hubungkan Printer & Mulai Jualan',
    description:
      'Buka aplikasi di browser Chrome/Edge, pairing printer thermal via Web Bluetooth, dan POS siap digunakan.',
  },
]

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      // Fallback ignored if clipboard permission is unavailable
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`Salin ${label}`}
      className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-700 hover:text-white cursor-pointer"
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-emerald-400" />
          <span className="text-emerald-300" aria-live="polite">Tersalin</span>
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5" />
          <span>Salin</span>
        </>
      )}
    </button>
  )
}

export default function App() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Navbar */}
      <header className="sticky top-0 z-50 border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <a href="#" className="flex items-center gap-2.5 font-bold tracking-tight text-white">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
              <Store className="h-5 w-5" />
            </span>
            <span className="text-lg">POS Kasir</span>
          </a>

          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-300 md:flex">
            <a href="#fitur" className="transition hover:text-white">
              Fitur
            </a>
            <a href="#arsitektur" className="transition hover:text-white">
              Arsitektur
            </a>
            <a href="#demo" className="transition hover:text-white">
              Live Demo
            </a>
            <a href="#setup" className="transition hover:text-white">
              Setup UMKM
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <a
              href={LIVE_DEMO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              <span>Live Demo</span>
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-slate-800/60 py-20 sm:py-28">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-500/15 via-slate-950 to-slate-950" />
          <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-3xl text-center">
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-300">
                <Cloud className="h-3.5 w-3.5" />
                <span>Cloudflare Edge-Native POS • Open Source untuk UMKM</span>
              </div>

              <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
                Sistem Kasir Modern di Atas{' '}
                <span className="bg-gradient-to-r from-emerald-400 to-cyan-400 bg-clip-text text-transparent">
                  Cloudflare Edge
                </span>
              </h1>

              <p className="mt-6 text-base leading-relaxed text-slate-300 sm:text-lg">
                Aplikasi Point of Sale ringkas dan cepat untuk UMKM Indonesia. Dibangun dengan{' '}
                <span className="font-semibold text-white">Hono, D1, R2, KV, Durable Objects</span>, dan{' '}
                <span className="font-semibold text-white">Web Bluetooth</span> untuk cetak struk thermal langsung dari
                browser.
              </p>

              <div className="mt-9 flex flex-col items-center justify-center gap-3.5 sm:flex-row">
                <a
                  href={LIVE_DEMO_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 sm:w-auto"
                >
                  <span>Coba Live Demo</span>
                  <ArrowRight className="h-4 w-4" />
                </a>

                <a
                  href={DEPLOY_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-orange-500/40 bg-orange-500/10 px-6 py-3.5 text-sm font-bold text-orange-300 transition hover:bg-orange-500/20 sm:w-auto"
                >
                  <Rocket className="h-4 w-4" />
                  <span>Deploy to Cloudflare</span>
                </a>
              </div>

              <p className="mt-4 text-xs text-slate-400">
                Domain showcase: <span className="font-mono text-slate-300">kasir.agprastyo.com</span> • Live app:{' '}
                <a
                  href={LIVE_DEMO_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-emerald-400 underline decoration-emerald-500/40 underline-offset-4 hover:text-emerald-300"
                >
                  app-kasir.agprastyo.com
                </a>
              </p>
            </div>
          </div>
        </section>

        {/* Fitur */}
        <section id="fitur" className="border-b border-slate-800/60 py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-bold tracking-widest text-emerald-400 uppercase">Fitur Utama</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Dirancang untuk Operasional Kasir Harian
              </h2>
              <p className="mt-3 text-slate-400">
                Fokus pada kecepatan transaksi, kemudahan penggunaan oleh kasir, dan keandalan data di cloud.
              </p>
            </div>

            <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => {
                const Icon = feature.icon
                return (
                  <div
                    key={feature.title}
                    className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 transition hover:border-slate-700 hover:bg-slate-900"
                  >
                    <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400 ring-1 ring-emerald-500/20">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-lg font-semibold text-white">{feature.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-400">{feature.description}</p>
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        {/* Arsitektur Cloudflare */}
        <section id="arsitektur" className="border-b border-slate-800/60 bg-slate-900/25 py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-bold tracking-widest text-cyan-400 uppercase">Arsitektur Edge</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Full-Stack Cloudflare Workers & Web APIs
              </h2>
              <p className="mt-3 text-slate-400">
                Tanpa server tradisional atau biaya VPS bulanan. Seluruh layanan berjalan serverless di jaringan edge
                Cloudflare.
              </p>
            </div>

            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {ARCHITECTURE_STACK.map((item) => {
                const Icon = item.icon
                return (
                  <div
                    key={item.name}
                    className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950/80 p-6"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <span className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border ${item.color}`}>
                          <Icon className="h-5 w-5" />
                        </span>
                        <span className="rounded-full border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300">
                          {item.badge}
                        </span>
                      </div>
                      <h3 className="mt-4 text-lg font-bold text-white">{item.name}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-slate-400">{item.description}</p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </section>

        {/* Live Demo & Akun Demo */}
        <section id="demo" className="border-b border-slate-800/60 py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <p className="text-xs font-bold tracking-widest text-emerald-400 uppercase">Live Demo</p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                  Coba Langsung dengan Akun Demo
                </h2>
                <p className="mt-3 text-slate-400">
                  Masuk ke{' '}
                  <a
                    href={LIVE_DEMO_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-emerald-400 underline decoration-emerald-500/40 underline-offset-4 hover:text-emerald-300"
                  >
                    app-kasir.agprastyo.com
                  </a>{' '}
                  menggunakan salah satu peran di bawah ini untuk menguji alur kerja kasir hingga manajemen toko.
                </p>
              </div>

              <a
                href={LIVE_DEMO_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 self-start rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 md:self-auto"
              >
                <span>Buka Aplikasi Demo</span>
                <ExternalLink className="h-4 w-4" />
              </a>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {DEMO_ACCOUNTS.map((account) => (
                <div key={account.role} className={`rounded-2xl border p-6 ${account.accent}`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-5 w-5 text-slate-200" />
                      <h3 className="text-lg font-bold text-white">{account.role}</h3>
                    </div>
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${account.badgeColor}`}>
                      {account.badge}
                    </span>
                  </div>

                  <p className="mt-3 text-sm text-slate-300">{account.permissions}</p>

                  <div className="mt-5 space-y-3 rounded-xl border border-slate-800/90 bg-slate-950/70 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-slate-400 uppercase">Email</p>
                        <p className="truncate font-mono text-xs text-slate-200">{account.email}</p>
                      </div>
                      <CopyButton value={account.email} label={`email ${account.role}`} />
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5">
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-slate-400 uppercase">Password</p>
                        <p className="flex items-center gap-1.5 font-mono text-xs text-slate-200">
                          <Lock className="h-3 w-3 text-slate-400" />
                          {account.password}
                        </p>
                      </div>
                      <CopyButton value={account.password} label={`password ${account.role}`} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Panduan Setup UMKM & Deploy */}
        <section id="setup" className="py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/30 p-8 sm:p-12">
              <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
                <div className="max-w-2xl">
                  <p className="text-xs font-bold tracking-widest text-orange-400 uppercase">Panduan Setup UMKM</p>
                  <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                    Deploy Toko Anda Sendiri dalam Hitungan Menit
                  </h2>
                  <p className="mt-3 text-slate-300">
                    Cocok untuk warung, kedai kopi, retail, hingga minimarket yang ingin memiliki sistem POS sendiri di
                    Cloudflare Free Tier.
                  </p>
                </div>

                <a
                  href={DEPLOY_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center justify-center gap-2.5 rounded-xl bg-orange-500 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-orange-500/20 transition hover:bg-orange-400"
                >
                  <Rocket className="h-4 w-4" />
                  <span>Deploy to Cloudflare</span>
                </a>
              </div>

              <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {SETUP_STEPS.map((item) => (
                  <div key={item.step} className="rounded-2xl border border-slate-800/90 bg-slate-950/70 p-5">
                    <span className="font-mono text-xs font-bold text-emerald-400">LANGKAH {item.step}</span>
                    <h3 className="mt-2 text-base font-bold text-white">{item.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-400">{item.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-sm text-slate-400 sm:flex-row sm:px-6">
          <p>
            © {new Date().getFullYear()} <span className="font-semibold text-slate-200">POS Kasir</span> •{' '}
            <span className="font-mono text-xs">kasir.agprastyo.com</span>
          </p>
          <div className="flex items-center gap-5">
            <a href={LIVE_DEMO_URL} target="_blank" rel="noreferrer" className="transition hover:text-white">
              Live Demo
            </a>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="transition hover:text-white">
              GitHub Repository
            </a>
          </div>
        </div>
      </footer>
    </div>
  )
}

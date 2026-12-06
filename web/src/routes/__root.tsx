import { createRootRouteWithContext, Outlet } from '@tanstack/react-router'
import type { QueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ThemeProvider } from 'next-themes'
import { lazy, Suspense } from 'react'

import { AuthProvider } from '@/context/AuthContext'
import { Toaster } from "@/components/ui/sonner.tsx";
import { ThemeManager } from "@/components/ThemeManager.tsx";
import { ShiftProvider } from "@/context/ShiftContext";

const DevToolsPanel = import.meta.env.DEV
    ? lazy(() =>
        import('@/components/DevToolsPanel')
    )
    : null


export const Route = createRootRouteWithContext<{
    queryClient: QueryClient
}>()({
    notFoundComponent: NotFound,
    errorComponent: RootError,
    component: RootComponent,
})


function RootComponent() {

    return (
        <>
            <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
                <AuthProvider>
                    <ShiftProvider>
                        <ThemeManager />
                        <Outlet />
                    </ShiftProvider>
                </AuthProvider>
                {import.meta.env.DEV && DevToolsPanel && (
                    <Suspense fallback={null}>
                        <DevToolsPanel />
                    </Suspense>
                )}
            </ThemeProvider>
            <Toaster />
        </>
    )
}


function RootError({ error }: { error: any }) {
    const { t } = useTranslation()
    const message =
        error?.message ??
        error?.response?.data?.message ??
        t('errors.default_message')

    return (
        <div className="min-h-screen flex items-center justify-center p-6 ">
            <div className="text-center max-w-md">
                <h1 className="text-4xl font-extrabold text-white mb-2">{t('errors.unexpected_error.title')}</h1>
                <p className="text-muted-foreground mb-4">
                    {t('errors.unexpected_error.desc')}
                </p>
                <pre className="text-sm text-destructive bg-muted rounded-md p-3 overflow-auto">
                    {String(message)}
                </pre>
                <a
                    href="/"
                    className="mt-6 inline-block px-6 py-3 bg-primary text-primary-foreground rounded-md hover:opacity-95"
                >
                    {t('errors.go_home')}
                </a>
            </div>
        </div>
    )
}

function NotFound() {
    const { t } = useTranslation()
    return (
        <div className="min-h-screen flex items-center justify-center p-6">
            <div className="w-full max-w-md p-8 text-center">
                <h1 className="text-6xl font-extrabold text-foreground">{t('errors.not_found.title')}</h1>
                <p className="mt-4 text-sm text-muted-foreground">{t('errors.not_found.desc')}</p>
                <a
                    href="/"
                    className="mt-6 inline-flex items-center justify-center rounded-md bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-sm hover:opacity-95"
                >
                    {t('errors.go_home')}
                </a>
            </div>
        </div>
    )
}
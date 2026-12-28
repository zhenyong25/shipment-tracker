import { createRouter, createWebHistory } from 'vue-router'
import { isShared } from './config'
import { BRAND } from './lib/brand'
import TodayView from './views/TodayView.vue'
import DashboardView from './views/DashboardView.vue'
import JobListView from './views/JobListView.vue'
import JobView from './views/JobView.vue'
import NewJobView from './views/NewJobView.vue'
import UploadView from './views/UploadView.vue'
import DocumentsView from './views/DocumentsView.vue'
import MoneyView from './views/MoneyView.vue'
import AccountView from './views/AccountView.vue'
import NotFoundView from './views/NotFoundView.vue'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: DashboardView, meta: { title: 'Globe', immersive: true } },
    { path: '/globe', redirect: '/' }, // Where the globe was for a short while.
    { path: '/today', component: TodayView, meta: { title: 'Today' } },
    { path: '/jobs', component: JobListView, meta: { title: 'Jobs' } },
    { path: '/jobs/new', component: NewJobView, meta: { title: 'New job' } },
    { path: '/jobs/:id', component: JobView, props: true, meta: { title: 'Job' } },
    { path: '/jobs/:id/make/:kind', component: () => import('./views/MakeDocumentView.vue'), props: true, meta: { title: 'Make a document' } },
    { path: '/upload', component: UploadView, meta: { title: 'Upload documents' } },
    { path: '/documents', component: DocumentsView, meta: { title: 'Documents' } },
    { path: '/quotes', component: () => import('./views/QuotesView.vue'), meta: { title: 'Quotes' } },
    { path: '/quotes/:id', component: () => import('./views/QuoteView.vue'), props: true, meta: { title: 'Quotation' } },
    { path: '/rates/:id', component: () => import('./views/RateView.vue'), props: true, meta: { title: 'Carrier rate' } },
    { path: '/customers', component: () => import('./views/CustomersView.vue'), meta: { title: 'Customers' } },
    { path: '/customers/:name', component: () => import('./views/CustomerView.vue'), props: true, meta: { title: 'Customer' } },
    { path: '/money', component: MoneyView, meta: { title: 'Money' } },
    ...(isShared ? [
      { path: '/account', component: AccountView, meta: { title: 'Account' } },
      { path: '/history', component: () => import('./views/HistoryView.vue'), meta: { title: 'History' } },
    ] : []),
    { path: '/track/:token', component: () => import('./views/TrackView.vue'), props: true, meta: { title: 'Your shipment', open: true } },
    { path: '/:path(.*)*', component: NotFoundView, meta: { title: 'Page not found' } },
  ],
  scrollBehavior: (to, from, saved) => saved ?? (to.path === from.path ? undefined : { top: 0 }),
})

router.afterEach((to) => {
  document.title = `${to.meta.title} · ${BRAND}`
})

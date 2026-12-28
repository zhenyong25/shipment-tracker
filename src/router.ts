import { createRouter, createWebHistory } from 'vue-router'
import DashboardView from './views/DashboardView.vue'
import ShipmentListView from './views/ShipmentListView.vue'
import ShipmentDetailView from './views/ShipmentDetailView.vue'
import ShipmentFormView from './views/ShipmentFormView.vue'
import NotFoundView from './views/NotFoundView.vue'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: DashboardView, meta: { title: 'Dashboard' } },
    { path: '/shipments', component: ShipmentListView, meta: { title: 'Shipments' } },
    { path: '/shipments/new', component: ShipmentFormView, meta: { title: 'New shipment' } },
    { path: '/shipments/:id', component: ShipmentDetailView, props: true, meta: { title: 'Shipment' } },
    { path: '/shipments/:id/edit', component: ShipmentFormView, props: true, meta: { title: 'Edit shipment' } },
    { path: '/:path(.*)*', component: NotFoundView, meta: { title: 'Page not found' } },
  ],
  scrollBehavior: (_to, _from, saved) => saved ?? { top: 0 },
})

router.afterEach((to) => {
  document.title = `${to.meta.title} · Shipment Tracker`
})

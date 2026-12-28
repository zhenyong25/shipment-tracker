<template>
  <header class="topbar">
    <div class="wrap topbar-in">
      <RouterLink to="/" class="brand">Shipment Tracker</RouterLink>
      <nav aria-label="Main">
        <RouterLink to="/">Dashboard</RouterLink>
        <RouterLink to="/jobs">Jobs</RouterLink>
        <RouterLink to="/jobs/new">New job</RouterLink>
      </nav>
      <RouterLink to="/upload" class="btn primary">Upload document</RouterLink>
    </div>
  </header>
  <main class="wrap">
    <!-- The key resets a page's form when only the id in the address changes. -->
    <RouterView v-slot="{ Component, route }">
      <component :is="Component" :key="route.path" />
    </RouterView>
  </main>
</template>

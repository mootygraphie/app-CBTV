/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { initializeApp } from 'firebase/app'
import { getMessaging, onBackgroundMessage } from 'firebase/messaging/sw'
import { firebaseConfig } from './firebase-config'

declare const self: ServiceWorkerGlobalScope
self.skipWaiting()
cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/__/, /^\/agenda\//, /^\/labs\//] }))

if (firebaseConfig.apiKey) {
  const messaging = getMessaging(initializeApp(firebaseConfig))
  onBackgroundMessage(messaging, p => {
    if (p.notification) return // déjà affichée par Firebase
    const d = p.data || {}
    self.registration.showNotification(d.title || 'ComeBack TV', { body: d.body, icon: '/img/icon-192.png', badge: '/img/badge-96.png', data: { url: d.url || '/live' } })
  })
}
self.addEventListener('notificationclick', e => {
  e.notification.close()
  const url = (e.notification.data && e.notification.data.url) || (e.notification.data?.FCM_MSG?.notification?.click_action) || '/live'
  e.waitUntil(self.clients.openWindow(url))
})

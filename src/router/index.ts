import { createRouter, createWebHistory } from 'vue-router'
import DiscoverView from '@/views/DiscoverView.vue'
import DailyView from '@/views/DailyView.vue'
import PlaylistView from '@/views/PlaylistView.vue'
import RanksView from '@/views/RanksView.vue'
import RankView from '@/views/RankView.vue'
import SearchView from '@/views/SearchView.vue'
import FmView from '@/views/FmView.vue'
import RadioView from '@/views/RadioView.vue'
import ArtistView from '@/views/ArtistView.vue'
import AlbumView from '@/views/AlbumView.vue'
import LibraryView from '@/views/LibraryView.vue'
import HistoryView from '@/views/HistoryView.vue'
import PlayerView from '@/views/PlayerView.vue'
import SettingsView from '@/views/SettingsView.vue'
import LoginView from '@/views/LoginView.vue'
import ProfileView from '@/views/ProfileView.vue'
import LocalView from '@/views/LocalView.vue'
import StatsView from '@/views/StatsView.vue'
import MiniView from '@/views/MiniView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'discover', component: DiscoverView, meta: { title: '发现音乐' } },
    { path: '/daily', name: 'daily', component: DailyView, meta: { title: '每日推荐' } },
    { path: '/fm', name: 'fm', component: FmView, meta: { title: '私人漫游' } },
    { path: '/radio', name: 'radio', component: RadioView, meta: { title: '场景电台' } },
    { path: '/playlist/:id', name: 'playlist', component: PlaylistView, meta: { title: '歌单' } },
    { path: '/ranks', name: 'ranks', component: RanksView, meta: { title: '排行榜' } },
    { path: '/rank/:id', name: 'rank', component: RankView, meta: { title: '排行榜' } },
    { path: '/search', name: 'search', component: SearchView, meta: { title: '搜索' } },
    { path: '/artist/:id', name: 'artist', component: ArtistView, meta: { title: '歌手' } },
    { path: '/album/:id', name: 'album', component: AlbumView, meta: { title: '专辑' } },
    { path: '/library', name: 'library', component: LibraryView, meta: { title: '我的歌单' } },
    { path: '/history', name: 'history', component: HistoryView, meta: { title: '最近播放' } },
    { path: '/profile', name: 'profile', component: ProfileView, meta: { title: '个人主页' } },
    { path: '/local', name: 'local', component: LocalView, meta: { title: '本地音乐' } },
    { path: '/stats', name: 'stats', component: StatsView, meta: { title: '听歌统计' } },
    { path: '/mini', name: 'mini', component: MiniView, meta: { title: '迷你播放器', standalone: true } },
    { path: '/player', name: 'player', component: PlayerView, meta: { title: '正在播放', immersive: true } },
    { path: '/settings', name: 'settings', component: SettingsView, meta: { title: '设置' } },
    { path: '/login', name: 'login', component: LoginView, meta: { title: '登录', standalone: true } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

export default router

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../theme/theme';
import { useAuth } from '../context/AuthContext';
import { usePortfolio } from '../context/PortfolioContext';

export interface DesktopSidebarProps {
  activeRoute: string;
  onSelectRoute: (routeName: string) => void;
}

const NAV_ITEMS: Array<{
  route: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}> = [
  { route: 'Özet', label: 'Özet & AI Brifing', icon: 'sparkles-outline', activeIcon: 'sparkles' },
  { route: 'Canlı', label: 'Canlı İzleme', icon: 'pulse-outline', activeIcon: 'pulse' },
  { route: 'Varlıklar', label: 'Varlıklarım', icon: 'wallet-outline', activeIcon: 'wallet' },
  { route: 'Analiz', label: 'Performans & K/Z', icon: 'stats-chart-outline', activeIcon: 'stats-chart' },
  { route: 'Haber', label: 'Global Haberler', icon: 'newspaper-outline', activeIcon: 'newspaper' },
  { route: 'Araçlar', label: 'Araçlar & Güvenlik', icon: 'grid-outline', activeIcon: 'grid' },
];

export const DesktopSidebar: React.FC<DesktopSidebarProps> = ({ activeRoute, onSelectRoute }) => {
  const { user, logout } = useAuth();
  const { wsConnected } = usePortfolio();

  return (
    <View style={styles.sidebar}>
      {/* Brand */}
      <View style={styles.brand}>
        <View style={styles.logoMark}>
          <Ionicons name="pulse" size={20} color="#062016" />
        </View>
        <View>
          <Text style={styles.brandTitle}>VarlıkPulse</Text>
          <View style={styles.liveRow}>
            <View
              style={[
                styles.liveDot,
                { backgroundColor: wsConnected ? theme.colors.primary : theme.colors.gold },
              ]}
            />
            <Text style={styles.liveText}>{wsConnected ? 'Canlı Akım Aktif' : 'Bağlanıyor'}</Text>
          </View>
        </View>
      </View>

      {/* Nav Links */}
      <View style={styles.navList}>
        {NAV_ITEMS.map((item) => {
          const active = activeRoute === item.route;
          return (
            <TouchableOpacity
              key={item.route}
              style={[styles.navItem, active && styles.navItemActive]}
              onPress={() => onSelectRoute(item.route)}
              activeOpacity={0.78}
            >
              <Ionicons
                name={active ? item.activeIcon : item.icon}
                size={19}
                color={active ? theme.colors.primary : theme.colors.textSecondary}
              />
              <Text style={[styles.navLabel, active && styles.navLabelActive]}>{item.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* User Profile Footer */}
      {user && (
        <View style={styles.footer}>
          <View style={styles.userRow}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {user.name
                  .split(' ')
                  .map((w) => w[0])
                  .join('')
                  .toUpperCase()
                  .slice(0, 2)}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.userName} numberOfLines={1}>
                {user.name}
              </Text>
              <Text style={styles.userEmail} numberOfLines={1}>
                {user.email}
              </Text>
            </View>
          </View>
          <TouchableOpacity style={styles.logoutBtn} onPress={() => void logout()} activeOpacity={0.8}>
            <Ionicons name="log-out-outline" size={16} color={theme.colors.danger} />
            <Text style={styles.logoutText}>Güvenli Çıkış</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  sidebar: {
    width: 244,
    backgroundColor: '#0D121E',
    borderRightWidth: 1,
    borderRightColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: 16,
    paddingVertical: 22,
    justifyContent: 'space-between',
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 6,
    marginBottom: 26,
  },
  logoMark: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    color: theme.colors.text,
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  liveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  liveText: {
    color: theme.colors.textMuted,
    fontSize: 10.5,
    fontWeight: '600',
  },
  navList: {
    flex: 1,
    gap: 6,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 13,
    paddingVertical: 12,
    borderRadius: 12,
  },
  navItemActive: {
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.25)',
  },
  navLabel: {
    color: theme.colors.textSecondary,
    fontSize: 13.5,
    fontWeight: '600',
  },
  navLabelActive: {
    color: theme.colors.text,
    fontWeight: '800',
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: 14,
    gap: 10,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: theme.colors.primary,
    fontSize: 13,
    fontWeight: '800',
  },
  userName: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  userEmail: {
    color: theme.colors.textMuted,
    fontSize: 11,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: theme.colors.dangerSoft,
    borderWidth: 1,
    borderColor: 'rgba(244,63,94,0.3)',
  },
  logoutText: {
    color: theme.colors.danger,
    fontSize: 12.5,
    fontWeight: '700',
  },
});

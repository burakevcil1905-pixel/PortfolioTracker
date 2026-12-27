import React, { useState } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DarkTheme, createNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { theme } from './theme/theme';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PortfolioProvider } from './context/PortfolioContext';
import { useResponsive } from './hooks/useResponsive';
import { DesktopSidebar } from './components/DesktopSidebar';
import { AuthScreen } from './screens/AuthScreen';
import { HomeScreen } from './screens/HomeScreen';
import { WatchlistScreen } from './screens/WatchlistScreen';
import { AssetsScreen } from './screens/AssetsScreen';
import { PerformanceScreen } from './screens/PerformanceScreen';
import { NewsScreen } from './screens/NewsScreen';
import { ToolsScreen } from './screens/ToolsScreen';

const Tab = createBottomTabNavigator();
const navRef = createNavigationContainerRef<any>();

const NavTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: theme.colors.bg,
    card: theme.colors.bgSecondary,
    text: theme.colors.text,
    border: theme.colors.border,
    primary: theme.colors.primary,
  },
};

const RootRouter: React.FC = () => {
  const { user, initializing } = useAuth();
  const { isDesktop, isMobile } = useResponsive();
  const [activeRoute, setActiveRoute] = useState('Özet');

  if (initializing) {
    return (
      <View
        style={{
          flex: 1,
          width: '100%',
          backgroundColor: theme.colors.bg,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
        }}
      >
        <ActivityIndicator size="large" color={theme.colors.primary} />
        <Text style={{ color: theme.colors.textSecondary, fontSize: 13, fontWeight: '600' }}>
          Güvenli oturum doğrulanıyor...
        </Text>
      </View>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  // Keying PortfolioProvider by user.id guarantees zero in-memory data leakage across accounts
  return (
    <PortfolioProvider key={user.id}>
      <View style={{ flex: 1, width: '100%', flexDirection: isDesktop ? 'row' : 'column', backgroundColor: theme.colors.bg, overflow: 'hidden' }}>
        {isDesktop && (
          <DesktopSidebar
            activeRoute={activeRoute}
            onSelectRoute={(name) => {
              setActiveRoute(name);
              if (navRef.isReady()) navRef.navigate(name);
            }}
          />
        )}

        <View style={{ flex: 1, minWidth: 0, width: '100%', backgroundColor: theme.colors.bg }}>
          <NavigationContainer
            ref={navRef}
            theme={NavTheme}
            onStateChange={() => {
              const curr = navRef.getCurrentRoute()?.name;
              if (curr) setActiveRoute(curr);
            }}
          >
            <Tab.Navigator
              screenOptions={({ route }) => ({
                headerShown: false,
                tabBarActiveTintColor: theme.colors.primary,
                tabBarInactiveTintColor: theme.colors.textMuted,
                tabBarStyle: isDesktop
                  ? { display: 'none' }
                  : {
                      backgroundColor: '#0E131F',
                      borderTopColor: 'rgba(255,255,255,0.08)',
                      borderTopWidth: 1,
                      height: Platform.OS === 'ios' ? 84 : 66,
                      paddingBottom: Platform.OS === 'ios' ? 24 : 10,
                      paddingTop: 7,
                      paddingHorizontal: isMobile ? 2 : 12,
                    },
                tabBarItemStyle: {
                  minWidth: 0,
                  paddingHorizontal: 0,
                },
                tabBarLabelStyle: {
                  fontSize: isMobile ? 10 : 11,
                  fontWeight: '700',
                  marginTop: 1,
                },
                tabBarIcon: ({ focused, color }) => {
                  let iconName: keyof typeof Ionicons.glyphMap = 'home';
                  if (route.name === 'Özet') iconName = focused ? 'sparkles' : 'sparkles-outline';
                  else if (route.name === 'Canlı') iconName = focused ? 'pulse' : 'pulse-outline';
                  else if (route.name === 'Varlıklar') iconName = focused ? 'wallet' : 'wallet-outline';
                  else if (route.name === 'Analiz') iconName = focused ? 'stats-chart' : 'stats-chart-outline';
                  else if (route.name === 'Haber') iconName = focused ? 'newspaper' : 'newspaper-outline';
                  else if (route.name === 'Araçlar') iconName = focused ? 'grid' : 'grid-outline';
                  return <Ionicons name={iconName} size={20} color={color} />;
                },
              })}
            >
              <Tab.Screen name="Özet" component={HomeScreen} />
              <Tab.Screen name="Canlı" component={WatchlistScreen} />
              <Tab.Screen name="Varlıklar" component={AssetsScreen} />
              <Tab.Screen name="Analiz" component={PerformanceScreen} />
              <Tab.Screen name="Haber" component={NewsScreen} />
              <Tab.Screen name="Araçlar" component={ToolsScreen} />
            </Tab.Navigator>
          </NavigationContainer>
        </View>
      </View>
    </PortfolioProvider>
  );
};

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="light" />
        <View style={{ flex: 1, width: '100%', backgroundColor: theme.colors.bg, overflow: 'hidden' }}>
          <RootRouter />
        </View>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

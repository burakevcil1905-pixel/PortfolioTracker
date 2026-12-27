import React from 'react';
import { Platform, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { theme } from './theme/theme';
import { PortfolioProvider } from './context/PortfolioContext';
import { HomeScreen } from './screens/HomeScreen';
import { WatchlistScreen } from './screens/WatchlistScreen';
import { AssetsScreen } from './screens/AssetsScreen';
import { PerformanceScreen } from './screens/PerformanceScreen';
import { NewsScreen } from './screens/NewsScreen';
import { ToolsScreen } from './screens/ToolsScreen';

const Tab = createBottomTabNavigator();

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

export default function App() {
  return (
    <SafeAreaProvider>
      <PortfolioProvider>
        <StatusBar style="light" />
        <View
          style={{
            flex: 1,
            backgroundColor: theme.colors.bg,
            ...(Platform.OS === 'web'
              ? { maxWidth: 480, width: '100%', alignSelf: 'center', borderLeftWidth: 1, borderRightWidth: 1, borderColor: 'rgba(255,255,255,0.06)' }
              : {}),
          }}
        >
          <NavigationContainer theme={NavTheme}>
            <Tab.Navigator
              screenOptions={({ route }) => ({
                headerShown: false,
                tabBarActiveTintColor: theme.colors.primary,
                tabBarInactiveTintColor: theme.colors.textMuted,
                tabBarStyle: {
                  backgroundColor: '#0E131F',
                  borderTopColor: 'rgba(255,255,255,0.08)',
                  borderTopWidth: 1,
                  height: Platform.OS === 'ios' ? 84 : 64,
                  paddingBottom: Platform.OS === 'ios' ? 24 : 8,
                  paddingTop: 6,
                },
                tabBarLabelStyle: {
                  fontSize: 9.5,
                  fontWeight: '700',
                },
                tabBarIcon: ({ focused, color, size }) => {
                  let iconName: keyof typeof Ionicons.glyphMap = 'home';
                  if (route.name === 'Özet') iconName = focused ? 'sparkles' : 'sparkles-outline';
                  else if (route.name === 'Canlı') iconName = focused ? 'pulse' : 'pulse-outline';
                  else if (route.name === 'Varlıklar') iconName = focused ? 'wallet' : 'wallet-outline';
                  else if (route.name === 'Performans') iconName = focused ? 'stats-chart' : 'stats-chart-outline';
                  else if (route.name === 'Haberler') iconName = focused ? 'newspaper' : 'newspaper-outline';
                  else if (route.name === 'Araçlar') iconName = focused ? 'grid' : 'grid-outline';
                  return <Ionicons name={iconName} size={size - 3} color={color} />;
                },
              })}
            >
              <Tab.Screen name="Özet" component={HomeScreen} />
              <Tab.Screen name="Canlı" component={WatchlistScreen} />
              <Tab.Screen name="Varlıklar" component={AssetsScreen} />
              <Tab.Screen name="Performans" component={PerformanceScreen} />
              <Tab.Screen name="Haberler" component={NewsScreen} />
              <Tab.Screen name="Araçlar" component={ToolsScreen} />
            </Tab.Navigator>
          </NavigationContainer>
        </View>
      </PortfolioProvider>
    </SafeAreaProvider>
  );
}

import { Platform } from 'react-native';
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  type Theme as NavTheme,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useMemo } from 'react';

import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useTheme } from '@/design-system';
import { AssistantScreen } from '@/features/assistant/AssistantScreen';
import { FlaTVScreen, NewsListScreen } from '@/features/content/ContentListScreens';
import { CriaScreen } from '@/features/cria/CriaScreen';
import { DailyQuizScreen } from '@/features/nation/DailyQuizScreen';
import { DesignSystemScreen } from '@/features/dev/DesignSystemScreen';
import { NewsDetailScreen } from '@/features/content/NewsDetailScreen';
import { NotificationsScreen } from '@/features/content/NotificationsScreen';
import { VideoDetailScreen } from '@/features/content/VideoDetailScreen';
import { ShortVideoScreen } from '@/features/content/ShortVideoScreen';
import { MatchDetailScreen } from '@/features/matches/MatchDetailScreen';
import { PlayerProfileScreen } from '@/features/matches/PlayerProfileScreen';
import { StandingsScreen } from '@/features/matches/StandingsScreen';
import { CartScreen } from '@/features/nation/store/CartScreen';
import { CheckoutResultScreen } from '@/features/nation/store/CheckoutResultScreen';
import { CommunityScreen } from '@/features/nation/CommunityScreen';
import { GamificationScreen } from '@/features/nation/gamification/GamificationScreen';
import { MembershipPlanScreen } from '@/features/nation/MembershipPlanScreen';
import { AddCardScreen } from '@/features/payments/AddCardScreen';
import { StoreCheckoutScreen } from '@/features/nation/store/StoreCheckoutScreen';
import { PayDuesScreen } from '@/features/payments/PayDuesScreen';
import { PaymentMethodsScreen } from '@/features/payments/PaymentMethodsScreen';
import { MembershipScreen } from '@/features/nation/MembershipScreen';
import { PassportScreen } from '@/features/nation/gamification/PassportScreen';
import { ProductScreen } from '@/features/nation/store/ProductScreen';
import { RankingsScreen } from '@/features/nation/gamification/RankingsScreen';
import { StoreScreen } from '@/features/nation/store/StoreScreen';
import { FavoritesScreen, HistoryScreen } from '@/features/profile/ProfileScreen';
import { BolaoCreateScreen, BolaoJoinScreen } from '@/features/bolao/BolaoFormScreens';
import { BolaoGuessScreen } from '@/features/bolao/BolaoGuessScreen';
import { BolaoPoolScreen } from '@/features/bolao/BolaoPoolScreen';
import { BolaoScreen } from '@/features/bolao/BolaoScreen';
import { TrailScreen } from '@/features/nation/gamification/TrailScreen';
import { EditProfileScreen } from '@/features/profile/EditProfileScreen';
import { SettingsScreen } from '@/features/profile/SettingsScreen';
import { FeaturePresentationScreen } from '@/features/guidance/FeaturePresentation';
import { MaracanaScreen } from '@/features/maracana/MaracanaScreen';
import { FaceEnrollmentScreen } from '@/features/tickets/FaceEnrollmentScreen';
import { TicketDetailScreen } from '@/features/tickets/TicketDetailScreen';
import { TicketPurchaseScreen } from '@/features/tickets/TicketPurchaseScreen';
import { TicketWalletScreen } from '@/features/tickets/TicketWalletScreen';
import { navigateByName, navigationRef } from './navigationRef';
import { TabNavigator } from './TabNavigator';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();

  const navTheme = useMemo<NavTheme>(() => {
    const base = theme.scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: theme.colors.primaryText,
        background: theme.colors.background,
        card: theme.colors.surfaceElevated,
        text: theme.colors.textPrimary,
        border: theme.colors.border,
        notification: theme.colors.primary,
      },
    };
  }, [theme]);

  return (
    <NavigationContainer ref={navigationRef} theme={navTheme} onReady={openRouteFromUrl}>
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          animation: reduceMotion ? 'fade' : 'default',
          contentStyle: { backgroundColor: theme.colors.background },
        }}
      >
        <Stack.Screen name="Tabs" component={TabNavigator} />
        <Stack.Screen name="MatchDetail" component={MatchDetailScreen} />
        <Stack.Screen name="PlayerProfile" component={PlayerProfileScreen} />
        <Stack.Screen name="Standings" component={StandingsScreen} />
        <Stack.Screen name="News" component={NewsListScreen} />
        <Stack.Screen name="FlaTV" component={FlaTVScreen} />
        <Stack.Screen name="NewsDetail" component={NewsDetailScreen} />
        <Stack.Screen name="VideoDetail" component={VideoDetailScreen} />
        <Stack.Screen
          name="ShortVideo"
          component={ShortVideoScreen}
          options={{ gestureEnabled: false, fullScreenGestureEnabled: false }}
        />
        <Stack.Screen name="Notifications" component={NotificationsScreen} />
        {/* o mapa usa o arrasto da tela inteira: sair só pela seta do topo */}
        <Stack.Screen
          name="TicketPurchase"
          component={TicketPurchaseScreen}
          options={{ gestureEnabled: false, fullScreenGestureEnabled: false }}
        />
        <Stack.Screen name="TicketWallet" component={TicketWalletScreen} />
        <Stack.Screen name="TicketDetail" component={TicketDetailScreen} />
        <Stack.Screen
          name="FaceEnrollment"
          component={FaceEnrollmentScreen}
          options={{ gestureEnabled: false }}
        />
        <Stack.Screen name="StadiumMode" component={MaracanaScreen} />
        <Stack.Screen name="Cria" component={CriaScreen} />
        <Stack.Screen name="DailyQuiz" component={DailyQuizScreen} />
        <Stack.Screen name="Store" component={StoreScreen} />
        <Stack.Screen name="Product" component={ProductScreen} />
        <Stack.Screen name="Cart" component={CartScreen} />
        <Stack.Screen
          name="CheckoutResult"
          component={CheckoutResultScreen}
          options={{ gestureEnabled: false }}
        />
        <Stack.Screen name="Membership" component={MembershipScreen} />
        <Stack.Screen name="MembershipPlan" component={MembershipPlanScreen} />
        <Stack.Screen name="PaymentMethods" component={PaymentMethodsScreen} />
        <Stack.Screen name="AddCard" component={AddCardScreen} />
        <Stack.Screen name="PayDues" component={PayDuesScreen} />
        <Stack.Screen name="StoreCheckout" component={StoreCheckoutScreen} />
        <Stack.Screen
          name="Gamification"
          component={GamificationScreen}
          options={{ title: 'Sala de Troféus' }}
        />
        <Stack.Screen name="Trail" component={TrailScreen} />
        <Stack.Screen name="Rankings" component={RankingsScreen} />
        <Stack.Screen name="Passport" component={PassportScreen} />
        <Stack.Screen name="Community" component={CommunityScreen} />
        <Stack.Screen name="Bolao" component={BolaoScreen} />
        <Stack.Screen name="BolaoGuess" component={BolaoGuessScreen} />
        <Stack.Screen name="BolaoPool" component={BolaoPoolScreen} />
        <Stack.Screen name="BolaoCreate" component={BolaoCreateScreen} />
        <Stack.Screen name="BolaoJoin" component={BolaoJoinScreen} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="FeaturePresentation" component={FeaturePresentationScreen} />
        <Stack.Screen name="EditProfile" component={EditProfileScreen} />
        <Stack.Screen name="Favorites" component={FavoritesScreen} />
        <Stack.Screen name="History" component={HistoryScreen} />
        {__DEV__ && <Stack.Screen name="DesignSystem" component={DesignSystemScreen} />}
        <Stack.Screen
          name="Assistant"
          component={AssistantScreen}
          options={{ presentation: 'modal', animation: reduceMotion ? 'fade' : 'slide_from_bottom' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

/**
 * Só na versão web (prints de verificação): `?rota=StadiumMode&sectorId=...` abre a tela
 * direto. No celular não faz nada.
 */
function openRouteFromUrl() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const q = new URLSearchParams(window.location.search);
  const route = q.get('rota');
  if (!route) return;
  q.delete('rota');
  navigateByName(route, Object.fromEntries(q));
}

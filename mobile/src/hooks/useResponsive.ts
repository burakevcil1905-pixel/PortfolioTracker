import { Platform, useWindowDimensions } from 'react-native';

export interface ResponsiveLayout {
  width: number;
  height: number;
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isWeb: boolean;
  horizontalPadding: number;
  contentMaxWidth: number;
  modalMaxWidth: number;
}

/**
 * Unified UI/UX Breakpoint System:
 * - Mobile (< 768px): Full-width native phone ergonomics (iPhone SE -> iPhone 17 Pro Max & Android)
 * - Tablet (768px - 1099px): Centered multi-column iPad/Tablet layout
 * - Desktop (>= 1100px): Persistent Left Sidebar + wide institutional dashboard grid
 */
export function useResponsive(): ResponsiveLayout {
  const { width, height } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const isDesktop = isWeb && width >= 1100;
  const isTablet = width >= 768 && !isDesktop;
  const isMobile = width < 768;

  return {
    width,
    height,
    isMobile,
    isTablet,
    isDesktop,
    isWeb,
    horizontalPadding: isDesktop ? 28 : isTablet ? 22 : 14,
    contentMaxWidth: isDesktop ? 1160 : isTablet ? 860 : width,
    modalMaxWidth: isMobile ? width : 520,
  };
}

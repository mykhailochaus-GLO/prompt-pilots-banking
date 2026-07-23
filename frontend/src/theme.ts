/**
 * MUI theme derived from docs/design-system.md (Revolut-design-analysis).
 *
 * Key mappings:
 *  - primary        -> colors.primary  (#494fdf cobalt violet) — used sparingly
 *  - background     -> two-mode canvas: black app bar / white content
 *  - buttons        -> pill-shaped (rounded.full), 48px tall
 *  - cards          -> rounded.lg (20px), no drop shadows (hairline borders)
 *  - inputs         -> rounded.md (12px), 56px tall
 *  - body font      -> Inter 400; headings weight 500 with tight tracking
 *    (Aeonik Pro is proprietary — Inter is the documented substitute)
 */
import { createTheme } from '@mui/material/styles'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'

export const colors = {
  primary: '#494fdf',
  primaryBright: '#4f55f1',
  primaryDeep: '#3a40c4',
  ink: '#191c1f',
  body: '#1f2226',
  mute: '#505a63',
  stone: '#8d969e',
  canvasLight: '#ffffff',
  canvasDark: '#000000',
  surfaceSoft: '#f4f4f4',
  surfaceElevated: '#16181a',
  hairlineLight: '#e2e2e7',
  accentGreenText: '#006400',
  accentWarning: '#ec7e00',
  accentDanger: '#e23b4a',
  link: '#376cd5',
}

export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: colors.primary, dark: colors.primaryDeep, light: colors.primaryBright },
    text: { primary: colors.ink, secondary: colors.mute },
    background: { default: colors.canvasLight, paper: colors.canvasLight },
    success: { main: colors.accentGreenText },
    warning: { main: colors.accentWarning },
    error: { main: colors.accentDanger },
    divider: colors.hairlineLight,
  },
  typography: {
    fontFamily: '"Inter", system-ui, sans-serif',
    h1: { fontSize: 48, fontWeight: 500, lineHeight: 1.21, letterSpacing: '-0.48px' },
    h2: { fontSize: 40, fontWeight: 500, lineHeight: 1.2, letterSpacing: '-0.4px' },
    h3: { fontSize: 32, fontWeight: 500, lineHeight: 1.19, letterSpacing: '-0.32px' },
    h4: { fontSize: 24, fontWeight: 500, lineHeight: 1.33 },
    h5: { fontSize: 20, fontWeight: 500, lineHeight: 1.4 },
    body1: { fontSize: 16, fontWeight: 400, lineHeight: 1.5, letterSpacing: '0.24px' },
    body2: { fontSize: 14, fontWeight: 400, lineHeight: 1.43 },
    button: { fontSize: 16, fontWeight: 600, lineHeight: 1.5, letterSpacing: '0.24px', textTransform: 'none' },
    caption: { fontSize: 13, fontWeight: 400, lineHeight: 1.4 },
  },
  shape: { borderRadius: 12 },
  components: {
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 9999,
          padding: '10px 28px',
          minHeight: 48,
          boxShadow: 'none',
          '&:hover': { boxShadow: 'none' },
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 20,
          boxShadow: 'none',
          border: `1px solid ${colors.hairlineLight}`,
        },
      },
    },
    MuiPaper: {
      styleOverrides: { root: { boxShadow: 'none' } },
    },
    MuiOutlinedInput: {
      styleOverrides: { root: { borderRadius: 12, minHeight: 56 } },
    },
    MuiChip: {
      styleOverrides: { root: { borderRadius: 9999, backgroundColor: colors.surfaceSoft } },
    },
    MuiAppBar: {
      styleOverrides: {
        root: {
          backgroundColor: colors.canvasDark,
          color: colors.canvasLight,
          boxShadow: 'none',
        },
      },
    },
  },
})

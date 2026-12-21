import {
  ActionIcon,
  Alert,
  Button,
  Drawer,
  FileInput,
  NumberInput,
  Paper,
  Progress,
  SegmentedControl,
  Select,
  Switch,
  Textarea,
  TextInput,
  createTheme,
} from '@mantine/core'

export function syncThemeColor() {
  const canvas = getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim()
  if (canvas) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', canvas)
}

export const bookTheme = createTheme({
  primaryColor: 'ink',
  primaryShade: 7,
  autoContrast: true,
  defaultRadius: 'sm',
  fontFamily: '"Noto Sans SC", "Microsoft YaHei", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  headings: {
    fontFamily: 'var(--print)',
    fontWeight: '700',
  },
  radius: {
    xs: '4px',
    sm: '8px',
    md: '12px',
    lg: '16px',
    xl: '18px',
  },
  colors: {
    ink: ['#faf6f1', '#f3eae1', '#e7d9ca', '#d9c4ae', '#c5a78b', '#b38e6d', '#9d785b', '#89664e', '#70513d', '#533a2a'],
    teal: ['#f2f6fa', '#e5eef4', '#d3e3ef', '#bcd4e4', '#9fbdd2', '#809fb7', '#6287a1', '#41667e', '#36546b', '#253c4d'],
    gray: ['#f8f5ed', '#eee9dc', '#e0d9c9', '#cdc5b5', '#bbb19e', '#958b7c', '#796f60', '#665e51', '#50493e', '#3c382f'],
    red: ['#fcf2e9', '#f5e3d6', '#f4cbb5', '#efab89', '#df9576', '#c87a5e', '#af593e', '#9a4a32', '#803c29', '#603022'],
    blue: ['#eef3f3', '#dce8eb', '#ccdddf', '#b4cfd4', '#a1bbc2', '#829fa9', '#66848f', '#516d7a', '#425b64', '#30464e'],
    orange: ['#fff6e7', '#f7e9ce', '#f2dbb0', '#ebc98e', '#dbae6d', '#be9256', '#a77a3e', '#8c602a', '#754d1c', '#583b1a'],
  },
  components: {
    Paper: Paper.extend({
      defaultProps: { radius: 'lg', withBorder: true },
    }),
    Button: Button.extend({
      defaultProps: { radius: 'sm' },
    }),
    ActionIcon: ActionIcon.extend({
      defaultProps: { radius: 'sm' },
    }),
    SegmentedControl: SegmentedControl.extend({
      defaultProps: { radius: 'xl' },
    }),
    Select: Select.extend({
      defaultProps: { radius: 'sm', size: 'md' },
    }),
    TextInput: TextInput.extend({
      defaultProps: { radius: 'sm', size: 'md' },
    }),
    Textarea: Textarea.extend({
      defaultProps: { radius: 'sm', size: 'md' },
    }),
    NumberInput: NumberInput.extend({
      defaultProps: { radius: 'sm', size: 'md' },
    }),
    FileInput: FileInput.extend({
      defaultProps: { radius: 'sm', size: 'md' },
    }),
    Drawer: Drawer.extend({
      defaultProps: { position: 'bottom', radius: 'lg' },
    }),
    Progress: Progress.extend({
      defaultProps: { color: 'ink', radius: 'xs' },
    }),
    Switch: Switch.extend({
      defaultProps: {
        color: 'ink',
        styles: { body: { justifyContent: 'space-between' }, labelWrapper: { flex: 1 } },
      },
    }),
    Alert: Alert.extend({
      defaultProps: { radius: 'lg', variant: 'light' },
    }),
  },
})

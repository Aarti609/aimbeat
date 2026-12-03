import type { Config } from 'tailwindcss';

export default {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        ink: '#152238',
        orange: '#F59E0B',
      },
    },
  },
  plugins: [],
} satisfies Config;

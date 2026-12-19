/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Fraunces', 'Georgia', 'serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      colors: {
        cream: '#FBF7F0',
        parchment: '#F4ECE0',
        ink: '#1E1A16',
        saffron: '#D96B27',
        terracotta: '#B84A27',
        cardamom: '#3E6B48',
        ghee: '#E8A838',
        charcoal: '#28221D',
      },
    },
  },
  plugins: [],
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        woodcraft: {
          green: '#168447',
          'green-dark': '#116636',
          'green-light': '#e8f5ee',
          navy: '#17365D',
          'navy-dark': '#0f2540',
          cream: '#F8FAF9',
          surface: '#F3F6F8',
        },
      },
    },
  },
  plugins: [],
};

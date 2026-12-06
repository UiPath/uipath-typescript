import { createRoot } from 'react-dom/client';
import { RouterProvider } from '@tanstack/react-router';
import { AppThemeProvider } from '@/components/Theme';
import { router } from '@/router';
import '@/index.css';

createRoot(document.getElementById('root')!).render(
  <AppThemeProvider>
    <RouterProvider router={router} />
  </AppThemeProvider>,
);

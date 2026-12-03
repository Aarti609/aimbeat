import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Aimbeat Orders',
  description: 'Multi-tenant order management platform',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <script src="https://checkout.razorpay.com/v1/checkout.js" async />
      </head>
      <body>{children}</body>
    </html>
  );
}

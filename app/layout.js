import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata = {
  title: "SIGAF · IMSS HGZ No. 2",
  description: "Sistema de Gestión Administrativa y Financiera · HGZ No. 2, Aguascalientes",
};

export default function RootLayout({ children }) {
  return (
    <html lang="es" className={inter.variable}>
      <body>{children}</body>
    </html>
  );
}

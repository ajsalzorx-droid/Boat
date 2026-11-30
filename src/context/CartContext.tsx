"use client";

import React, { createContext, useContext, useState, useEffect } from 'react';
import { MenuItem } from '@/data/menu';
import { unitPrice } from '@/lib/offers';
import { choiceKey, savedChoices, type DishChoices } from '@/lib/dish-options';

// The order being put together: a restaurant table's order (menu ?table=, sent to the kitchen) or,
// anywhere else, the cart (/cart) that goes out as a delivery or a table booking's pre-order.
// Kept on this device, so it survives a reload and moving between pages. The server prices the
// dishes again when the order is placed, so a saved price never counts.
// One line per dish and choices (spice level, ingredients left out: src/lib/dish-options.ts),
// so the same dish "Mild" and "Extra Spicy" are two lines.

export interface CartItem {
  key: string; // the line: dish id + its choices (lineKey); changes when the choices change
  uid: string; // stays the same for the line's life (React list key, so an open editor stays open)
  item: MenuItem;
  quantity: number;
  choices?: DishChoices;
}

export const MAX_CART_QTY = 20; // of one line

export const lineKey = (id: string, choices?: DishChoices | null) => `${id}#${choiceKey(choices)}`;
const newUid = () => Math.random().toString(36).slice(2, 10);

interface CartContextType {
  cart: CartItem[];
  addToCart: (item: MenuItem, quantity?: number, choices?: DishChoices) => void;
  updateQuantity: (key: string, delta: number) => void; // key: CartItem.key
  removeFromCart: (key: string) => void;
  // Change a line's spice level / ingredients left out (the cart page, the table's order drawer)
  // uid: CartItem.uid; update works from the line's latest choices
  changeChoices: (uid: string, update: (prev: DishChoices) => DishChoices) => void;
  clearCart: () => void;
  cartTotal: number;
  cartCount: number;
  isCartOpen: boolean;
  setIsCartOpen: (isOpen: boolean) => void;
  // The menu is open at a restaurant table: its order bar takes the bottom of a phone screen
  atTable: boolean;
  setAtTable: (atTable: boolean) => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const STORE_KEY = 'boat-cart';

function savedCart(): CartItem[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
    if (!Array.isArray(saved)) return [];
    return saved
      .filter(
        (c): c is CartItem => !!c && typeof c.item?.id === 'string' && typeof c.item?.name === 'string' && Number.isInteger(c.quantity) && c.quantity > 0
      )
      .map((c) => {
        // Carts saved before choices existed have no key
        const choices = savedChoices(c.choices);
        return { item: c.item, choices, key: lineKey(c.item.id, choices), uid: typeof c.uid === 'string' && c.uid ? c.uid : newUid(), quantity: Math.min(c.quantity, MAX_CART_QTY) };
      });
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [atTable, setAtTable] = useState(false);
  // Saving starts only once the saved cart is read back (a state, so the first render's empty cart is never saved over it)
  const [loaded, setLoaded] = useState(false);

  // Read after the first render (the server has no saved cart), then save every change
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the device's saved cart, once
    setCart(savedCart());
    setLoaded(true);
    // Another tab changed it
    const sync = (e: StorageEvent) => {
      if (e.key === STORE_KEY) setCart(savedCart());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(cart));
    } catch {}
  }, [cart, loaded]);

  const addToCart = (item: MenuItem, quantity = 1, choices?: DishChoices) => {
    const clean = savedChoices(choices);
    const key = lineKey(item.id, clean);
    setCart(prev => {
      const existing = prev.find(i => i.key === key);
      if (existing) {
        return prev.map(i => i.key === key ? { ...i, item, quantity: Math.min(MAX_CART_QTY, i.quantity + quantity) } : i);
      }
      return [...prev, { key, uid: newUid(), item, choices: clean, quantity: Math.min(MAX_CART_QTY, quantity) }];
    });
  };

  const updateQuantity = (key: string, delta: number) => {
    setCart(prev => prev.map(i => {
      if (i.key === key) {
        const newQty = Math.min(MAX_CART_QTY, Math.max(0, i.quantity + delta));
        return { ...i, quantity: newQty };
      }
      return i;
    }).filter(i => i.quantity > 0));
  };

  const removeFromCart = (key: string) => setCart(prev => prev.filter(i => i.key !== key));

  // The line keeps its place; if another line already has these choices, the two become one
  const changeChoices = (uid: string, update: (prev: DishChoices) => DishChoices) => {
    setCart(prev => {
      const line = prev.find(i => i.uid === uid);
      if (!line) return prev;
      const key = line.key;
      const clean = savedChoices(update(line.choices ?? {}));
      const newKey = lineKey(line.item.id, clean);
      if (newKey === key) return prev.map(i => (i.key === key ? { ...i, choices: clean } : i));
      const other = prev.find(i => i.key === newKey);
      if (other) {
        return prev
          .filter(i => i.key !== newKey)
          .map(i => (i.key === key ? { ...i, key: newKey, choices: clean, quantity: Math.min(MAX_CART_QTY, i.quantity + other.quantity) } : i));
      }
      return prev.map(i => (i.key === key ? { ...i, key: newKey, choices: clean } : i));
    });
  };

  const clearCart = () => setCart([]);

  // Offer prices apply (the server works out the same total when the order is placed)
  const cartTotal = Math.round(cart.reduce((sum, item) => sum + unitPrice(item.item) * item.quantity, 0) * 100) / 100;
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <CartContext.Provider value={{ cart, addToCart, updateQuantity, removeFromCart, changeChoices, clearCart, cartTotal, cartCount, isCartOpen, setIsCartOpen, atTable, setAtTable }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (context === undefined) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}

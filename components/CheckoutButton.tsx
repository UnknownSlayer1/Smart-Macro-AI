import React, { useState } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../src/services/firebase';

const stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY as string);

interface CheckoutButtonProps {
  className?: string;
  buttonText?: string;
}

export const CheckoutButton: React.FC<CheckoutButtonProps> = ({
  className = '',
  buttonText = 'Subscribe Now'
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCheckout = async () => {
    setLoading(true);
    setError(null);
    try {
      const createStripeCheckoutSession = httpsCallable<
        { returnUrl: string },
        { id: string; url: string }
      >(functions, 'createStripeCheckoutSession');

      const response = await createStripeCheckoutSession({
        returnUrl: window.location.origin
      });

      const { url } = response.data;

      if (url) {
        window.location.href = url;
      } else {
        throw new Error('No checkout URL returned');
      }
    } catch (err: any) {
      console.error('Checkout error:', err);
      setError(err.message || 'An error occurred during checkout');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-center">
      <button
        onClick={handleCheckout}
        disabled={loading}
        className={`px-6 py-3 font-extrabold rounded-lg shadow-[0_4px_14px_0_rgba(234,179,8,0.39)] hover:shadow-[0_6px_20px_rgba(234,179,8,0.23)] hover:bg-gradient-to-tr bg-gradient-to-r from-yellow-400 via-yellow-300 to-yellow-500 text-yellow-950 border border-yellow-300 transition-all duration-200 ease-in-out transform hover:-translate-y-[1px] disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
      >
        {loading ? 'Processing...' : buttonText}
      </button>
      {error && (
        <p className="mt-2 text-sm text-red-600">{error}</p>
      )}
    </div>
  );
};

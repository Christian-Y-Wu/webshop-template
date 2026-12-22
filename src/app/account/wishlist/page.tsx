import { redirect } from 'next/navigation';

/** The wishlist moved out of the account area: it never needed a login. */
export default function OldWishlistPage() {
  redirect('/wishlist');
}

import React from 'react';
import './TermsOfService.css';

const TermsOfService = () => {
  return (
    <div className="terms-page-container">
      <section className="terms-hero">
        <h1>Terms of Service</h1>
        <p>Please read these terms carefully before using our service.</p>
      </section>

      <section className="terms-content">
        <p className="last-updated"><strong>Last Updated:</strong> August 23, 2025</p>

        <h2>1. Agreement to Terms</h2>
        <p>By accessing or using the Sepetix website and services ("Service"), you agree to be bound by these Terms of Service ("Terms"). If you disagree with any part of the terms, then you may not access the Service. These Terms apply to all visitors, users, and others who access or use the Service.</p>

        <h2>2. User Accounts</h2>
        <p>When you create an account with us, you must provide information that is accurate, complete, and current at all times. Failure to do so constitutes a breach of the Terms, which may result in immediate termination of your account on our Service. You are responsible for safeguarding the password that you use to access the Service and for any activities or actions under your password.</p>

        <h2>3. Products and Pricing</h2>
        <p>We make every effort to display as accurately as possible the colors, features, specifications, and details of the products available on the Service. However, we do not guarantee that they will be accurate, complete, reliable, current, or free of other errors. All products are subject to availability, and we cannot guarantee that items will be in stock. Prices for our products are subject to change without notice.</p>

        <h2>4. Orders and Payment</h2>
        <p>We reserve the right to refuse any order you place with us. We may, in our sole discretion, limit or cancel quantities purchased per person, per household, or per order. In the event that we make a change to or cancel an order, we may attempt to notify you by contacting the e-mail and/or billing address/phone number provided at the time the order was made. You agree to provide current, complete, and accurate purchase and account information for all purchases made at our store.</p>

        <h2>5. Shipping and Delivery</h2>
        <p>All orders are processed and shipped from our fulfillment centers. Shipping times are estimates and commence from the date of shipping, rather than the date of order. Standard delivery within Ankara, Türkiye may be faster, but national delivery times are generally 3-5 business days. We are not responsible for any delays caused by the shipping carrier or customs clearance processes.</p>

        <h2>6. Intellectual Property</h2>
        <p>The Service and its original content, features, and functionality are and will remain the exclusive property of Sepetix and its licensors. The Service is protected by copyright, trademark, and other laws of both Türkiye and foreign countries. Our trademarks may not be used in connection with any product or service without the prior written consent of Sepetix.</p>
        
        <h2>7. Limitation of Liability</h2>
        <p>In no event shall Sepetix, nor its directors, employees, partners, agents, suppliers, or affiliates, be liable for any indirect, incidental, special, consequential or punitive damages, including without limitation, loss of profits, data, use, goodwill, or other intangible losses, resulting from your access to or use of or inability to access or use the Service.</p>
        
        <h2>8. Governing Law</h2>
        <p>These Terms shall be governed and construed in accordance with the laws of the Republic of Türkiye, without regard to its conflict of law provisions. Any disputes will be handled in the competent courts of Ankara.</p>

        <h2>9. Changes to Terms</h2>
        <p>We reserve the right, at our sole discretion, to modify or replace these Terms at any time. We will provide at least 30 days' notice prior to any new terms taking effect. By continuing to access or use our Service after those revisions become effective, you agree to be bound by the revised terms.</p>

        <h2>10. Contact Us</h2>
        <p>If you have any questions about these Terms, please contact us through our <a href="/contact">Contact Page</a>.</p>
      </section>
    </div>
  );
};

export default TermsOfService;
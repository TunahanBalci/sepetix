import React, { useState } from 'react';

import './FAQ.css';

const faqData = [
  {
    question: 'How long does shipping take?',
    answer: 'Standard shipping within Türkiye typically takes 3-5 business days. International shipping times vary depending on the destination, but usually range from 7-14 business days. You will receive a tracking number once your order has shipped.'
  },
  {
    question: 'What is your return policy?',
    answer: 'We accept returns within 30 days of receipt, provided the item is in its original, unused condition with all tags attached. To initiate a return, please visit our Shipping & Returns page for detailed instructions.'
  },
  {
    question: 'Can I change or cancel my order?',
    answer: 'You can change or cancel your order within 2 hours of placing it. After this period, the order may already be in the processing stage. Please contact our support team immediately at support@sepetix.com for assistance.'
  },
  {
    question: 'What payment methods do you accept?',
    answer: 'We accept all major credit cards (Visa, MasterCard, American Express), as well as secure payment options like PayPal. All transactions are encrypted for your security.'
  },
  {
    question: 'How do I track my order?',
    answer: 'Once your order is shipped, you will receive an email with a tracking link. You can use this link to follow your package\'s journey. You can also find the tracking information in your account dashboard under "My Orders".'
  },
  {
    question: 'Do I need an account to place an order?',
    answer: 'No, you can check out as a guest. However, creating an account allows you to track your orders easily, save your shipping information, and enjoy a faster checkout process for future purchases.'
  }
];

const FAQItem = ({ faq, index, openIndex, setOpenIndex }) => {
  const isOpen = index === openIndex;

  const toggleOpen = () => {
    setOpenIndex(isOpen ? null : index);
  };

  return (
    <div className="faq-item">
      <button className="faq-question" onClick={toggleOpen}>
        <span>{faq.question}</span>
        <span className={`faq-icon ${isOpen ? 'open' : ''}`}>+</span>
      </button>
      <div className={`faq-answer ${isOpen ? 'open' : ''}`}>
        <p>{faq.answer}</p>
      </div>
    </div>
  );
};

const FAQ = () => {
  const [openIndex, setOpenIndex] = useState(null);

  return (
    <>
      <div className="faq-page-container">
        <section className="faq-hero">
          <h1>Frequently Asked Questions</h1>
          <p>Have questions? We're here to help. Find answers to common queries below.</p>
        </section>

        <section className="faq-list">
          {faqData.map((faq, index) => (
            <FAQItem 
              key={index} 
              faq={faq}
              index={index}
              openIndex={openIndex}
              setOpenIndex={setOpenIndex}
            />
          ))}
        </section>
      </div>
      
    </>
  );
};

export default FAQ;
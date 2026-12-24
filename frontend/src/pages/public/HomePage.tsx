import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import {
  BatteryCharging,
  Bot,
  Box,
  ChevronLeft,
  ChevronRight,
  Cog,
  Compass,
  Cpu,
  Fan,
  Package,
  PackageCheck,
  Plane,
  Radio,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Video,
  Wrench,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';

import { getCategories, getProducts } from '../../api/catalog/catalogApi';
import { normalizeError } from '../../api/errors';
import type {
  CategoryResponse,
  NormalizedApiError,
  ProductResponse,
} from '../../api/types';
import { useAuth } from '../../auth/useAuth';
import { ProductCard } from '../../components/product/ProductCard';
import { Alert } from '../../components/ui/Alert/Alert';
import { Button } from '../../components/ui/Button/Button';
import { EmptyState } from '../../components/ui/EmptyState/EmptyState';
import { Skeleton } from '../../components/ui/Skeleton/Skeleton';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { paths } from '../../routes/paths';
import './home.css';

const HOMEPAGE_FETCH_SIZE = 100;
const FEATURED_LIMIT = 8;
const SECTION_LIMIT = 4;
const RECENT_LIMIT = 4;

const benefits = [
  {
    icon: Cpu,
    title: 'Verified hardware metadata',
    text: 'Brand, model, key specifications and source links travel with every catalogue product.',
  },
  {
    icon: PackageCheck,
    title: 'Honest stock visibility',
    text: 'In-stock, low-stock and out-of-stock states come from the live product API.',
  },
  {
    icon: ShieldCheck,
    title: 'Role-secured accounts',
    text: 'Customer, Staff and Admin access is enforced by the backend, not just hidden in the UI.',
  },
  {
    icon: Truck,
    title: 'Order status tracking',
    text: 'Follow every order from pending through shipped to delivered in your account.',
  },
];

function matches(product: ProductResponse, pattern: RegExp): boolean {
  return pattern.test(product.categoryName) || pattern.test(product.name);
}

function iconForCategory(name: string): LucideIcon {
  if (/drone|uav|aerial/i.test(name)) return Plane;
  if (/fpv|video|goggle/i.test(name)) return Video;
  if (/battery|charging|power/i.test(name)) return BatteryCharging;
  if (/flight controller|navigation|gps/i.test(name)) return Compass;
  if (/frame|mechanical/i.test(name)) return Box;
  if (/motor|esc/i.test(name)) return Cog;
  if (/propeller/i.test(name)) return Fan;
  if (/radio|control/i.test(name)) return Radio;
  if (/robot/i.test(name)) return Bot;
  if (/tool|repair/i.test(name)) return Wrench;
  if (/electronic|development|board|sensor/i.test(name)) return Cpu;
  if (/gadget/i.test(name)) return Zap;
  return Package;
}

interface HomeData {
  products: ProductResponse[];
  categories: CategoryResponse[];
  productCount: number;
}

/**
 * Reveals sections with a short, one-time transition as they enter the
 * viewport. Without IntersectionObserver, or with reduced motion requested,
 * every section is simply shown immediately.
 */
function useScrollReveal(rootRef: RefObject<HTMLDivElement | null>, ready: boolean) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const elements = Array.from(
      root.querySelectorAll<HTMLElement>('[data-reveal]'),
    );
    if (elements.length === 0) return;

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion || typeof IntersectionObserver === 'undefined') {
      elements.forEach((element) => element.classList.add('is-revealed'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '80px 0px 80px 0px', threshold: 0.05 },
    );

    elements.forEach((element) => {
      if (!element.classList.contains('is-revealed')) {
        observer.observe(element);
      }
    });

    return () => observer.disconnect();
  }, [rootRef, ready]);
}

/**
 * Original schematic artwork drawn inline: no third-party image is needed and
 * it stays crisp at every breakpoint under the strict image CSP.
 */
function DroneSchematic() {
  return (
    <svg
      className="home-hero__schematic"
      viewBox="0 0 520 360"
      role="img"
      aria-label="Technical schematic of a quadcopter flight controller and airframe"
    >
      <defs>
        <linearGradient id="drone-frame" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#0891b2" stopOpacity="0.55" />
        </linearGradient>
        <radialGradient id="drone-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#22d3ee" stopOpacity="0" />
        </radialGradient>
      </defs>

      <circle cx="260" cy="180" r="155" fill="url(#drone-glow)" />
      <circle
        cx="260"
        cy="180"
        r="128"
        fill="none"
        stroke="rgba(34,211,238,0.22)"
        strokeDasharray="3 7"
      />
      <circle cx="260" cy="180" r="92" fill="none" stroke="rgba(255,255,255,0.1)" />
      <path d="M60 180h400M260 20v320" stroke="rgba(255,255,255,0.08)" strokeDasharray="4 8" />

      {/* Arms */}
      <g stroke="url(#drone-frame)" strokeWidth="7" strokeLinecap="round">
        <path d="M260 180 158 92" />
        <path d="M260 180 362 92" />
        <path d="M260 180 158 268" />
        <path d="M260 180 362 268" />
      </g>

      {/* Rotor rings and hubs */}
      {[
        [158, 92],
        [362, 92],
        [158, 268],
        [362, 268],
      ].map(([cx, cy]) => (
        <g key={`${cx}-${cy}`}>
          <ellipse
            cx={cx}
            cy={cy}
            rx="50"
            ry="18"
            fill="rgba(34,211,238,0.07)"
            stroke="rgba(34,211,238,0.6)"
            strokeWidth="1.6"
          />
          <circle cx={cx} cy={cy} r="8" fill="#0d1a2d" stroke="#22d3ee" strokeWidth="2.5" />
          <path
            d={`M${cx - 42} ${cy} h84`}
            stroke="rgba(255,255,255,0.35)"
            strokeWidth="1.4"
            strokeDasharray="5 5"
          />
        </g>
      ))}

      {/* Center body */}
      <rect
        x="220"
        y="146"
        width="80"
        height="68"
        rx="12"
        fill="#0d1a2d"
        stroke="#22d3ee"
        strokeWidth="2.4"
      />
      <rect
        x="238"
        y="164"
        width="44"
        height="22"
        rx="4"
        fill="rgba(34,211,238,0.16)"
        stroke="rgba(34,211,238,0.7)"
      />
      <circle cx="260" cy="198" r="7" fill="#ff6b2c" />
      <circle
        cx="260"
        cy="198"
        r="13"
        fill="none"
        stroke="rgba(255,107,44,0.45)"
        strokeDasharray="2 4"
      />

      {/* Telemetry ticks */}
      <g fill="rgba(255,255,255,0.55)" fontFamily="monospace" fontSize="9" letterSpacing="1.4">
        <text x="34" y="34">UAV / FC-01</text>
        <text x="404" y="338">4S · 5.8GHZ</text>
      </g>
      <g stroke="rgba(34,211,238,0.55)" strokeWidth="1.4">
        <path d="M34 46h34M34 46v10" />
        <path d="M486 314h-34M486 314v-10" />
      </g>
    </svg>
  );
}

/**
 * Public storefront landing page.
 *
 * Every product, category and count shown here comes from the live public API;
 * there are no hard-coded statistics, ratings or testimonials.
 */
export function HomePage() {
  useDocumentTitle();
  const { isAuthenticated, user } = useAuth();

  const [data, setData] = useState<HomeData | null>(null);
  const [error, setError] = useState<NormalizedApiError | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const pageRef = useRef<HTMLDivElement>(null);
  const categoryRailRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;

    Promise.all([
      getProducts({
        sortBy: 'createdAtUtc',
        sortOrder: 'desc',
        page: 1,
        pageSize: HOMEPAGE_FETCH_SIZE,
      }),
      getCategories(),
    ])
      .then(([productPage, categories]) => {
        if (active) {
          setData({
            products: [...productPage.items],
            categories: [...categories],
            productCount: productPage.totalCount,
          });
          setError(null);
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(normalizeError(requestError));
        }
      });

    return () => {
      active = false;
    };
  }, [reloadKey]);

  useScrollReveal(pageRef, data !== null);

  const retry = () => {
    setError(null);
    setData(null);
    setReloadKey((current) => current + 1);
  };

  const scrollCategories = (direction: -1 | 1) => {
    const rail = categoryRailRef.current;
    if (!rail) {
      return;
    }

    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const distance = Math.max(280, Math.min(rail.clientWidth * 0.8, 560));

    rail.scrollBy({
      left: direction * distance,
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  };

  const isLoading = data === null && error === null;

  const featured = data ? data.products.slice(0, FEATURED_LIMIT) : [];
  const featuredIds = new Set(featured.map((product) => product.id));
  const recentProducts = data
    ? data.products
        .filter((product) => !featuredIds.has(product.id))
        .slice(0, RECENT_LIMIT)
    : [];

  const droneCategoryIds = data
    ? data.categories
        .filter((category) => /drone|uav/i.test(category.name))
        .map((category) => category.id)
    : [];
  const droneProducts = data
    ? data.products
        .filter(
          (product) =>
            droneCategoryIds.includes(product.categoryId) ||
            matches(product, /drone|uav/i),
        )
        .slice(0, SECTION_LIMIT)
    : [];
  const fpvProducts = data
    ? data.products
        .filter((product) =>
          matches(
            product,
            /fpv|flight controller|navigation|frame|motor|esc|propeller|radio control|battery|batteries|charging|charger/i,
          ) && !droneCategoryIds.includes(product.categoryId),
        )
        .slice(0, SECTION_LIMIT)
    : [];
  const roboticsProducts = data
    ? data.products
        .filter((product) =>
          matches(product, /robot|electronics|development|gadget|tool|repair/i),
        )
        .slice(0, SECTION_LIMIT)
    : [];
  const visibleCategories = data ? data.categories : [];
  const droneCategoryId = droneCategoryIds[0];

  const primaryCta = (() => {
    if (!isAuthenticated) {
      return { to: paths.products, label: 'Browse products' };
    }
    if (user?.role === 'Staff' || user?.role === 'Admin') {
      return { to: paths.admin, label: 'Open dashboard' };
    }
    return { to: paths.products, label: 'Browse products' };
  })();

  const secondaryCta = (() => {
    if (!isAuthenticated) {
      return { to: paths.register, label: 'Create an account' };
    }
    if (user?.role === 'Customer') {
      return { to: paths.orders, label: 'View my orders' };
    }
    return { to: paths.adminOrders, label: 'View orders' };
  })();

  return (
    <div className="home-page" ref={pageRef}>
      <section className="home-hero">
        <div className="container home-hero__inner">
          <div className="home-hero__copy">
            <p className="home-hero__eyebrow">
              <Radio size={14} aria-hidden="true" />
              Drones, UAVs, robotics and electronics
            </p>
            <h1 className="hero__title">Power Your Next Innovation.</h1>
            <p className="hero__lead">
              Explore drones, FPV systems, UAV components, robotics and advanced
              electronics.
            </p>

            <div className="hero__actions">
              <Link to={primaryCta.to} className="btn btn--primary btn--md">
                {primaryCta.label}
              </Link>
              <Link to={secondaryCta.to} className="btn btn--secondary btn--md">
                {secondaryCta.label}
              </Link>
            </div>

            <ul className="home-hero__points" aria-label="Store highlights">
              <li>
                <PackageCheck size={16} aria-hidden="true" /> Live stock counts
              </li>
              <li>
                <ShieldCheck size={16} aria-hidden="true" /> Role-based access
              </li>
              <li>
                <Truck size={16} aria-hidden="true" /> Order status tracking
              </li>
            </ul>
          </div>

          <div className="home-hero__visual">
            <figure className="home-hero__frame">
              <img
                src="/images/hero-drone.jpg"
                alt="A camera drone on display"
                className="home-hero__photo"
                loading="eager"
              />
              <div className="home-hero__overlay" aria-hidden="true" />
              <DroneSchematic />
              <figcaption className="home-hero__caption">
                <span>Airframe, avionics and control</span>
                <span className="home-hero__live">
                  <span className="home-hero__pulse" aria-hidden="true" /> Live catalogue
                </span>
              </figcaption>
            </figure>

            <div className="home-telemetry" aria-label="Catalogue summary">
              <div className="home-telemetry__item">
                <span className="home-telemetry__label">Products</span>
                <strong className="home-telemetry__value">
                  {data ? data.productCount : '—'}
                </strong>
              </div>
              <div className="home-telemetry__item">
                <span className="home-telemetry__label">Categories</span>
                <strong className="home-telemetry__value">
                  {data ? data.categories.length : '—'}
                </strong>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="container home-page__body">
        {error ? (
          <Alert variant="danger" title="Could not load the storefront">
            <p>
              We could not reach the product catalogue right now. Please try
              again.
            </p>
            {error.isRetryable ? (
              <div className="home-section__actions">
                <Button variant="secondary" onClick={retry}>
                  Try again
                </Button>
              </div>
            ) : (
              <div className="home-section__actions">
                <Link to={paths.products} className="btn btn--secondary btn--md">
                  Open the catalogue
                </Link>
              </div>
            )}
          </Alert>
        ) : null}

        <section
          className="home-section home-reveal"
          data-reveal
          aria-labelledby="featured-heading"
        >
          <div className="home-section__head">
            <div>
              <h2 id="featured-heading" className="home-section__title">
                Featured Products
              </h2>
              <p className="home-section__subtitle">
                Newly listed gear from the live drone, robotics and electronics
                catalogue.
              </p>
            </div>
            <Link to={paths.products} className="home-section__link">
              View all products
            </Link>
          </div>

          {isLoading ? (
            <div
              className="home-product-grid"
              role="status"
              aria-busy="true"
              aria-label="Loading featured products"
            >
              {Array.from({ length: 4 }, (_, index) => (
                <Skeleton key={index} height="17rem" />
              ))}
            </div>
          ) : data && data.products.length > 0 ? (
            <ul className="home-product-grid">
              {featured.map((product) => (
                <li key={product.id}>
                  <ProductCard product={product} />
                </li>
              ))}
            </ul>
          ) : !error ? (
            <EmptyState
              icon={<ShoppingBag size={22} />}
              title="No products yet"
              description="Active products will appear here as soon as they are added to the catalogue."
              action={
                <Link to={paths.products} className="btn btn--secondary btn--md">
                  Open the catalogue
                </Link>
              }
            />
          ) : null}
        </section>

        {data && droneProducts.length > 0 ? (
          <section
            className="home-section home-reveal"
            data-reveal
            aria-labelledby="drones-heading"
          >
            <div className="home-section__head">
              <div>
                <h2 id="drones-heading" className="home-section__title">
                  Featured drone collections
                </h2>
                <p className="home-section__subtitle">
                  Ready-to-fly camera and FPV aircraft from the live catalogue.
                </p>
              </div>
              <Link
                to={
                  droneCategoryId
                    ? `${paths.products}?category=${droneCategoryId}`
                    : paths.products
                }
                className="home-section__link"
              >
                Shop drones
              </Link>
            </div>
            <ul className="home-product-grid">
              {droneProducts.map((product) => (
                <li key={product.id}>
                  <ProductCard product={product} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section
          className="home-category-band home-reveal"
          data-reveal
          aria-labelledby="categories-heading"
        >
          <div className="home-category-band__head">
            <div>
              <h2 id="categories-heading" className="home-section__title">
                Shop by Category
              </h2>
              <p className="home-section__subtitle home-section__subtitle--inverse">
                Jump straight into the part of the stack you need.
              </p>
            </div>

            {data && data.categories.length > 0 ? (
              <div className="home-category-nav">
                <button
                  type="button"
                  className="home-category-nav__button"
                  aria-label="Scroll categories left"
                  onClick={() => scrollCategories(-1)}
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="home-category-nav__button"
                  aria-label="Scroll categories right"
                  onClick={() => scrollCategories(1)}
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </div>
            ) : null}
          </div>

          {isLoading ? (
            <div
              className="home-category-rail"
              role="status"
              aria-busy="true"
              aria-label="Loading categories"
            >
              <div className="home-category-track">
                {Array.from({ length: 4 }, (_, index) => (
                  <div className="home-category-skeleton" key={index}>
                    <Skeleton height="10.5rem" />
                  </div>
                ))}
              </div>
            </div>
          ) : data && visibleCategories.length > 0 ? (
            <div className="home-category-rail" ref={categoryRailRef}>
              <ul className="home-category-track">
                {visibleCategories.map((category) => {
                  const Icon = iconForCategory(category.name);
                  return (
                    <li key={category.id}>
                      <Link
                        to={`${paths.products}?category=${category.id}`}
                        className="home-category-card"
                      >
                        <span className="home-category-card__icon" aria-hidden="true">
                          <Icon size={20} />
                        </span>
                        <span className="home-category-card__name">
                          {category.name}
                        </span>
                        <span className="home-category-card__description">
                          {category.description || 'Browse this category'}
                        </span>
                        <span className="home-category-card__action">
                          Browse category
                          <span
                            className="home-category-card__arrow"
                            aria-hidden="true"
                          >
                            <ChevronRight size={15} />
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : !error ? (
            <EmptyState
              icon={<PackageCheck size={22} />}
              title="No categories yet"
              description="Categories will appear here once they are created."
            />
          ) : null}
        </section>

        {data && fpvProducts.length > 0 ? (
          <section
            className="home-section home-reveal"
            data-reveal
            aria-labelledby="fpv-heading"
          >
            <div className="home-section__head">
              <div>
                <h2 id="fpv-heading" className="home-section__title">
                  FPV &amp; UAV components
                </h2>
                <p className="home-section__subtitle">
                  Propellers, power systems, radios, flight controllers and
                  electronics for your next build.
                </p>
              </div>
              <Link to={paths.products} className="home-section__link">
                Explore components
              </Link>
            </div>
            <ul className="home-product-grid">
              {fpvProducts.map((product) => (
                <li key={product.id}>
                  <ProductCard product={product} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {data && roboticsProducts.length > 0 ? (
          <section
            className="home-section home-reveal"
            data-reveal
            aria-labelledby="robotics-heading"
          >
            <div className="home-section__head">
              <div>
                <h2 id="robotics-heading" className="home-section__title">
                  Robotics &amp; electronics
                </h2>
                <p className="home-section__subtitle">
                  Development boards, sensors, robot kits and bench tools.
                </p>
              </div>
              <Link to={paths.products} className="home-section__link">
                See the robotics range
              </Link>
            </div>
            <ul className="home-product-grid">
              {roboticsProducts.map((product) => (
                <li key={product.id}>
                  <ProductCard product={product} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {data && recentProducts.length > 0 ? (
          <section
            className="home-section home-reveal"
            data-reveal
            aria-labelledby="recent-heading"
          >
            <div className="home-section__head">
              <div>
                <h2 id="recent-heading" className="home-section__title">
                  Recently added
                </h2>
                <p className="home-section__subtitle">
                  The newest products in the catalogue.
                </p>
              </div>
            </div>

            <ul className="home-product-grid home-product-grid--recent">
              {recentProducts.map((product) => (
                <li key={product.id}>
                  <ProductCard product={product} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section
          className="home-section home-reveal"
          data-reveal
          aria-labelledby="benefits-heading"
        >
          <div className="home-section__head">
            <div>
              <h2 id="benefits-heading" className="home-section__title">
                Why shop with CommerceCore
              </h2>
              <p className="home-section__subtitle">
                Clear features built into the store experience.
              </p>
            </div>
          </div>

          <ul className="home-benefit-grid">
            {benefits.map((benefit) => {
              const Icon = benefit.icon;
              return (
                <li key={benefit.title} className="home-benefit-card">
                  <span className="home-benefit-card__icon" aria-hidden="true">
                    <Icon size={20} />
                  </span>
                  <h3 className="home-benefit-card__title">{benefit.title}</h3>
                  <p className="home-benefit-card__text">{benefit.text}</p>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="home-cta-band home-reveal" data-reveal aria-labelledby="cta-heading">
          <div>
            <h2 id="cta-heading" className="home-cta-band__title">
              Ready to build your next idea?
            </h2>
            <p className="home-cta-band__text">
              Search by product or brand, filter by category and compare prices
              across the live inventory.
            </p>
          </div>
          <Link to={paths.products} className="btn btn--primary btn--md">
            Explore the catalogue
          </Link>
        </section>
      </div>
    </div>
  );
}

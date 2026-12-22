/*
 * مفرزنات الرند — البيانات الافتراضية للمتجر
 * يمكن لصاحب المتجر تعديل كل شيء من لوحة التحكم، أو تعديل هذا الملف مباشرة.
 * ملاحظة: عند النشر على GitHub Pages يتم تحميل data.json (إن وُجد) قبل هذا الملف.
 */
window.ARRAND_DEFAULT_DATA = {
  schema: 1,
  store: {
    name: "مفرزنات الرند",
    tagline: "حلويات الرند • مذاق بيتي أصيل",
    ramadanWord: "رمضان",
    logo: "assets/logo.jpg",
    whatsapp: "966570960560"
  },
  colors: {
    primary: "#b45a9c",
    secondary: "#147f91",
    accent: "#c79a4f",
    cream: "#fbf8f3"
  },
  announcement: {
    visible: true,
    text: "خصم 10% لفترة محدودة"
  },
  banners: {
    hero: true,
    features: true,
    steps: true,
    cta: true,
    decor: true
  },
  hero: {
    kicker: "أهلاً بكم في مفرزنات الرند",
    title: "مائدة عامرة بأشهى المفرزنات",
    subtitle: "سمبوسة مقرمشة، بف هش، مطبق محمّر، وحشوات وكشنة جاهزة… نجهّز لكم نكهات البيت الأصيلة لتكتمل مائدتكم الرمضانية.",
    primaryCta: "تسوّق الآن",
    secondaryCta: "اطلب عبر واتساب"
  },
  ctaBanner: {
    title: "تفكر بطلب عزيمة أو إفطار جماعي؟",
    text: "نجهّز طلباتكم الكبيرة بعناية ونرتّب موعد الاستلام أو التوصيل بما يناسبكم.",
    button: "تواصل معنا عبر واتساب"
  },
  globalDiscount: {
    enabled: false,
    percent: 10
  },
  sections: [
    {
      id: "sambusa",
      title: "السمبوسة",
      subtitle: "مقرمشة على الأصول، محشوة يومياً بأجود المكونات",
      icon: "sambusa",
      theme: "purple",
      visible: true
    },
    {
      id: "pastries",
      title: "المعجنات والبف والمطبق",
      subtitle: "بف هش، أصابع جبن ذهبية، ومطبق محمّر على الطريقة الأصيلة",
      icon: "pastry",
      theme: "teal",
      visible: true
    },
    {
      id: "kashna",
      title: "الكشنة والحشوات والبطاطس",
      subtitle: "حشوات جاهزة وكشنة غنية تكمل مائدتك أو مطبخك",
      icon: "bowl",
      theme: "gold",
      visible: true
    },
    {
      id: "spices",
      title: "البهارات",
      subtitle: "خلطات الرند الخاصة بنكهاتها المميزة",
      icon: "spice",
      theme: "rose",
      visible: true
    }
  ],
  products: [
    {
      id: "s_chicken",
      name: "سمبوسة دجاج",
      desc: "عجينة رقيقة مقرمشة بحشوة دجاج متبلة على الطريقة البيتية.",
      section: "sambusa",
      unit: "الحبة",
      price: 2,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "s_halloumi",
      name: "سمبوسة حلوم",
      desc: "حلوم طازج مشوّح مع لمسة من النعناع داخل عجينة ذهبية.",
      section: "sambusa",
      unit: "الحبة",
      price: 2,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "s_pizza",
      name: "سمبوسة بيتزا",
      desc: "حشوة بيتزا غنية بالجبن والصلصة والفلفل الملوّن.",
      section: "sambusa",
      unit: "الحبة",
      price: 2,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "s_cheese",
      name: "سمبوسة جبن",
      desc: "جبنة ذائبة ممتدة داخل سمبوسة مقرمشة، محبوبة الصغار والكبار.",
      section: "sambusa",
      unit: "الحبة",
      price: 2,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "s_hashi",
      name: "سمبوسة حاشي",
      desc: "حاشي طري متبل بخلطة الرند الخاصة، طعم أصيل يليق بمائدتكم.",
      section: "sambusa",
      unit: "الحبة",
      price: 2,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "s_cheese_small",
      name: "سمبوسة جبن صغير",
      desc: "علبة 20 حبة سمبوسة جبن صغيرة الحجم، مثالية للتجميع والإفطار الجماعي.",
      section: "sambusa",
      unit: "20 حبة",
      price: 15,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "sambusa"
    },
    {
      id: "p_cheese_fingers",
      name: "أصابع جبن",
      desc: "أصابع ذهبية مقرمشة بحشوة جبن كريمية، تُخبز طازجة وتقدم ساخنة.",
      section: "pastries",
      unit: "20 حبة",
      price: 15,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "p_puff_chicken",
      name: "بف دجاج",
      desc: "بف هش محشو بدجاج متبل بخلطة الرند.",
      section: "pastries",
      unit: "الحبة",
      price: 2.5,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "p_puff_egg",
      name: "بف بيض بالشيدر",
      desc: "بف خفيف بحشوة البيض وجبن الشيدر الذائب.",
      section: "pastries",
      unit: "الحبة",
      price: 2.5,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "p_puff_cheese",
      name: "بف جبن مالح",
      desc: "بف هش بحشوة الجبن المالح، توازن مثالي بين الطراوة والملوحة.",
      section: "pastries",
      unit: "الحبة",
      price: 2.5,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "p_puff_hashi",
      name: "بف حاشي",
      desc: "بف ذهبي بحشوة حاشي طرية متبلة.",
      section: "pastries",
      unit: "الحبة",
      price: 2.5,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "p_mutabbaq_meat",
      name: "مطبق لحم",
      desc: "مطبق محمّر بحشوة لحم متبلة وبصل، على طريقة المطبق الأصيلة.",
      section: "pastries",
      unit: "الحبة",
      price: 2.5,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "p_mutabbaq_egg",
      name: "مطبق بيض بالشيدر",
      desc: "طبقات مقرمشة من المطبق مع البيض وجبن الشيدر.",
      section: "pastries",
      unit: "الحبة",
      price: 2.5,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "k_liquid",
      name: "كشنة سائلة مطحونة",
      desc: "كشنة سائلة مطحونة بخلطة الرند، جاهزة للتقديم مع السمبوسة أو المعجنات.",
      section: "kashna",
      unit: "الحبة",
      price: 3,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "k_pizza",
      name: "كشنة بيتزا",
      desc: "كشنة بيتزا غنية بالنكهات الإيطالية، جاهزة للاستخدام.",
      section: "kashna",
      unit: "الحبة",
      price: 3,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "k_fajita",
      name: "حشوة فاهيتا",
      desc: "خضار وفاهيتا متبلة بخلطة الرند، جاهزة لحشوات السمبوسة والمعجنات.",
      section: "kashna",
      unit: "علبة (نص كيلو تقريباً)",
      price: 35,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "k_kudo",
      name: "حشوة كودو",
      desc: "حشوة كودو بطعمها الغني وملمسها الطري، جاهزة لحشوات السمبوسة والمعجنات.",
      section: "kashna",
      unit: "علبة (نص كيلو تقريباً)",
      price: 33,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "k_kudo_smoked",
      name: "حشوة كودو مدخن",
      desc: "نكهة الكودو المدخنة بلمسة شواء مميزة، جاهزة لحشواتك.",
      section: "kashna",
      unit: "علبة (نص كيلو تقريباً)",
      price: 33,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "k_potato_balls",
      name: "كرات البطاطس بحشوة الجبن",
      desc: "كرات بطاطس ذهبية مقرمشة من الخارج، بحشوة جبن ذائبة من الداخل.",
      section: "kashna",
      unit: "علبة",
      price: 50,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "sp_arrand",
      name: "بهارات الرند",
      desc: "خلطة بهارات الرند الخاصة لمذاق متوازن وعميق.",
      section: "spices",
      unit: "عبوة",
      price: 14,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "sp_white",
      name: "بهارات الرند البيضاء",
      desc: "خلطة بيضاء ناعمة بنكهة متوازنة، مثالية للطبخ اليومي.",
      section: "spices",
      unit: "عبوة",
      price: 14,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    },
    {
      id: "sp_citrus",
      name: "حمضيات الرند",
      desc: "بهارات حمضيات الرند بنكهة منعشة تكمل المشويات والأطباق.",
      section: "spices",
      unit: "عبوة",
      price: 14,
      available: true,
      stock: null,
      discount: { enabled: false, type: "percent", value: 0, showOnCard: true },
      art: "auto"
    }
  ]
};

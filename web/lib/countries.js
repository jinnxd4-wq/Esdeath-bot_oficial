/**
 * Códigos de país para WhatsApp / Baileys.
 * Cuba (+53) y el resto del mundo: el número final es solo dígitos
 * (código país + número nacional, sin + ni espacios).
 */
const COUNTRIES = [
  { code: "53", iso: "CU", name: "Cuba", flag: "🇨🇺", example: "51234567", min: 8, max: 8 },
  { code: "52", iso: "MX", name: "México", flag: "🇲🇽", example: "5512345678", min: 10, max: 10 },
  { code: "54", iso: "AR", name: "Argentina", flag: "🇦🇷", example: "91123456789", min: 10, max: 12 },
  { code: "57", iso: "CO", name: "Colombia", flag: "🇨🇴", example: "3001234567", min: 10, max: 10 },
  { code: "51", iso: "PE", name: "Perú", flag: "🇵🇪", example: "912345678", min: 9, max: 9 },
  { code: "56", iso: "CL", name: "Chile", flag: "🇨🇱", example: "912345678", min: 9, max: 9 },
  { code: "58", iso: "VE", name: "Venezuela", flag: "🇻🇪", example: "4121234567", min: 10, max: 10 },
  { code: "593", iso: "EC", name: "Ecuador", flag: "🇪🇨", example: "991234567", min: 9, max: 9 },
  { code: "591", iso: "BO", name: "Bolivia", flag: "🇧🇴", example: "71234567", min: 8, max: 8 },
  { code: "595", iso: "PY", name: "Paraguay", flag: "🇵🇾", example: "981234567", min: 9, max: 9 },
  { code: "598", iso: "UY", name: "Uruguay", flag: "🇺🇾", example: "91234567", min: 8, max: 8 },
  { code: "502", iso: "GT", name: "Guatemala", flag: "🇬🇹", example: "51234567", min: 8, max: 8 },
  { code: "503", iso: "SV", name: "El Salvador", flag: "🇸🇻", example: "71234567", min: 8, max: 8 },
  { code: "504", iso: "HN", name: "Honduras", flag: "🇭🇳", example: "91234567", min: 8, max: 8 },
  { code: "505", iso: "NI", name: "Nicaragua", flag: "🇳🇮", example: "81234567", min: 8, max: 8 },
  { code: "506", iso: "CR", name: "Costa Rica", flag: "🇨🇷", example: "83123456", min: 8, max: 8 },
  { code: "507", iso: "PA", name: "Panamá", flag: "🇵🇦", example: "61234567", min: 8, max: 8 },
  { code: "509", iso: "HT", name: "Haití", flag: "🇭🇹", example: "34101234", min: 8, max: 8 },
  { code: "1", iso: "DO", name: "Rep. Dominicana", flag: "🇩🇴", example: "8091234567", min: 10, max: 10 },
  { code: "1", iso: "US", name: "Estados Unidos", flag: "🇺🇸", example: "2025550123", min: 10, max: 10 },
  { code: "1", iso: "CA", name: "Canadá", flag: "🇨🇦", example: "4165550123", min: 10, max: 10 },
  { code: "34", iso: "ES", name: "España", flag: "🇪🇸", example: "612345678", min: 9, max: 9 },
  { code: "55", iso: "BR", name: "Brasil", flag: "🇧🇷", example: "11987654321", min: 10, max: 11 },
  { code: "39", iso: "IT", name: "Italia", flag: "🇮🇹", example: "3123456789", min: 9, max: 12 },
  { code: "33", iso: "FR", name: "Francia", flag: "🇫🇷", example: "612345678", min: 9, max: 9 },
  { code: "49", iso: "DE", name: "Alemania", flag: "🇩🇪", example: "15123456789", min: 10, max: 12 },
  { code: "44", iso: "GB", name: "Reino Unido", flag: "🇬🇧", example: "7400123456", min: 10, max: 10 },
  { code: "351", iso: "PT", name: "Portugal", flag: "🇵🇹", example: "912345678", min: 9, max: 9 },
  { code: "34", iso: "ES2", name: "España (alt)", flag: "🇪🇸", example: "612345678", min: 9, max: 9 },
  { code: "212", iso: "MA", name: "Marruecos", flag: "🇲🇦", example: "612345678", min: 9, max: 9 },
  { code: "213", iso: "DZ", name: "Argelia", flag: "🇩🇿", example: "551234567", min: 9, max: 9 },
  { code: "20", iso: "EG", name: "Egipto", flag: "🇪🇬", example: "1001234567", min: 10, max: 10 },
  { code: "234", iso: "NG", name: "Nigeria", flag: "🇳🇬", example: "8012345678", min: 10, max: 10 },
  { code: "27", iso: "ZA", name: "Sudáfrica", flag: "🇿🇦", example: "821234567", min: 9, max: 9 },
  { code: "91", iso: "IN", name: "India", flag: "🇮🇳", example: "9123456789", min: 10, max: 10 },
  { code: "62", iso: "ID", name: "Indonesia", flag: "🇮🇩", example: "81234567890", min: 10, max: 12 },
  { code: "63", iso: "PH", name: "Filipinas", flag: "🇵🇭", example: "9123456789", min: 10, max: 10 },
  { code: "66", iso: "TH", name: "Tailandia", flag: "🇹🇭", example: "812345678", min: 9, max: 9 },
  { code: "84", iso: "VN", name: "Vietnam", flag: "🇻🇳", example: "912345678", min: 9, max: 10 },
  { code: "81", iso: "JP", name: "Japón", flag: "🇯🇵", example: "9012345678", min: 10, max: 11 },
  { code: "82", iso: "KR", name: "Corea del Sur", flag: "🇰🇷", example: "1012345678", min: 10, max: 11 },
  { code: "86", iso: "CN", name: "China", flag: "🇨🇳", example: "13812345678", min: 11, max: 11 },
  { code: "61", iso: "AU", name: "Australia", flag: "🇦🇺", example: "412345678", min: 9, max: 9 },
  { code: "7", iso: "RU", name: "Rusia", flag: "🇷🇺", example: "9123456789", min: 10, max: 10 },
  { code: "90", iso: "TR", name: "Turquía", flag: "🇹🇷", example: "5012345678", min: 10, max: 10 },
  { code: "966", iso: "SA", name: "Arabia Saudita", flag: "🇸🇦", example: "512345678", min: 9, max: 9 },
  { code: "971", iso: "AE", name: "Emiratos Árabes", flag: "🇦🇪", example: "501234567", min: 9, max: 9 },
  { code: "972", iso: "IL", name: "Israel", flag: "🇮🇱", example: "501234567", min: 9, max: 9 },
  { code: "92", iso: "PK", name: "Pakistán", flag: "🇵🇰", example: "3012345678", min: 10, max: 10 },
  { code: "880", iso: "BD", name: "Bangladés", flag: "🇧🇩", example: "1712345678", min: 10, max: 10 },
  { code: "94", iso: "LK", name: "Sri Lanka", flag: "🇱🇰", example: "712345678", min: 9, max: 9 },
  { code: "95", iso: "MM", name: "Myanmar", flag: "🇲🇲", example: "9212345678", min: 9, max: 10 },
  { code: "855", iso: "KH", name: "Camboya", flag: "🇰🇭", example: "912345678", min: 8, max: 9 },
  { code: "856", iso: "LA", name: "Laos", flag: "🇱🇦", example: "2023123456", min: 10, max: 10 },
  { code: "60", iso: "MY", name: "Malasia", flag: "🇲🇾", example: "123456789", min: 9, max: 10 },
  { code: "65", iso: "SG", name: "Singapur", flag: "🇸🇬", example: "81234567", min: 8, max: 8 },
  { code: "852", iso: "HK", name: "Hong Kong", flag: "🇭🇰", example: "51234567", min: 8, max: 8 },
  { code: "853", iso: "MO", name: "Macao", flag: "🇲🇴", example: "66123456", min: 8, max: 8 },
  { code: "886", iso: "TW", name: "Taiwán", flag: "🇹🇼", example: "912345678", min: 9, max: 9 },
  { code: "64", iso: "NZ", name: "Nueva Zelanda", flag: "🇳🇿", example: "211234567", min: 8, max: 10 },
  { code: "31", iso: "NL", name: "Países Bajos", flag: "🇳🇱", example: "612345678", min: 9, max: 9 },
  { code: "32", iso: "BE", name: "Bélgica", flag: "🇧🇪", example: "470123456", min: 9, max: 9 },
  { code: "41", iso: "CH", name: "Suiza", flag: "🇨🇭", example: "781234567", min: 9, max: 9 },
  { code: "43", iso: "AT", name: "Austria", flag: "🇦🇹", example: "6641234567", min: 10, max: 12 },
  { code: "48", iso: "PL", name: "Polonia", flag: "🇵🇱", example: "512345678", min: 9, max: 9 },
  { code: "40", iso: "RO", name: "Rumanía", flag: "🇷🇴", example: "712345678", min: 9, max: 9 },
  { code: "36", iso: "HU", name: "Hungría", flag: "🇭🇺", example: "201234567", min: 9, max: 9 },
  { code: "420", iso: "CZ", name: "Chequia", flag: "🇨🇿", example: "601123456", min: 9, max: 9 },
  { code: "46", iso: "SE", name: "Suecia", flag: "🇸🇪", example: "701234567", min: 9, max: 10 },
  { code: "47", iso: "NO", name: "Noruega", flag: "🇳🇴", example: "40612345", min: 8, max: 8 },
  { code: "45", iso: "DK", name: "Dinamarca", flag: "🇩🇰", example: "20123456", min: 8, max: 8 },
  { code: "358", iso: "FI", name: "Finlandia", flag: "🇫🇮", example: "412345678", min: 9, max: 10 },
  { code: "30", iso: "GR", name: "Grecia", flag: "🇬🇷", example: "6912345678", min: 10, max: 10 },
  { code: "353", iso: "IE", name: "Irlanda", flag: "🇮🇪", example: "851234567", min: 9, max: 9 },
  { code: "380", iso: "UA", name: "Ucrania", flag: "🇺🇦", example: "501234567", min: 9, max: 9 },
  { code: "375", iso: "BY", name: "Bielorrusia", flag: "🇧🇾", example: "291234567", min: 9, max: 9 },
  { code: "998", iso: "UZ", name: "Uzbekistán", flag: "🇺🇿", example: "901234567", min: 9, max: 9 },
  { code: "996", iso: "KG", name: "Kirguistán", flag: "🇰🇬", example: "700123456", min: 9, max: 9 },
  { code: "992", iso: "TJ", name: "Tayikistán", flag: "🇹🇯", example: "917123456", min: 9, max: 9 },
  { code: "993", iso: "TM", name: "Turkmenistán", flag: "🇹🇲", example: "66123456", min: 8, max: 8 },
  { code: "994", iso: "AZ", name: "Azerbaiyán", flag: "🇦🇿", example: "501234567", min: 9, max: 9 },
  { code: "995", iso: "GE", name: "Georgia", flag: "🇬🇪", example: "555123456", min: 9, max: 9 },
  { code: "374", iso: "AM", name: "Armenia", flag: "🇦🇲", example: "91123456", min: 8, max: 8 },
  { code: "98", iso: "IR", name: "Irán", flag: "🇮🇷", example: "9123456789", min: 10, max: 10 },
  { code: "964", iso: "IQ", name: "Irak", flag: "🇮🇶", example: "7901234567", min: 10, max: 10 },
  { code: "962", iso: "JO", name: "Jordania", flag: "🇯🇴", example: "790123456", min: 9, max: 9 },
  { code: "961", iso: "LB", name: "Líbano", flag: "🇱🇧", example: "71123456", min: 8, max: 8 },
  { code: "963", iso: "SY", name: "Siria", flag: "🇸🇾", example: "944567890", min: 9, max: 9 },
  { code: "970", iso: "PS", name: "Palestina", flag: "🇵🇸", example: "599123456", min: 9, max: 9 },
  { code: "218", iso: "LY", name: "Libia", flag: "🇱🇾", example: "912345678", min: 9, max: 10 },
  { code: "216", iso: "TN", name: "Túnez", flag: "🇹🇳", example: "20123456", min: 8, max: 8 },
  { code: "249", iso: "SD", name: "Sudán", flag: "🇸🇩", example: "912345678", min: 9, max: 9 },
  { code: "251", iso: "ET", name: "Etiopía", flag: "🇪🇹", example: "911234567", min: 9, max: 9 },
  { code: "254", iso: "KE", name: "Kenia", flag: "🇰🇪", example: "712345678", min: 9, max: 9 },
  { code: "255", iso: "TZ", name: "Tanzania", flag: "🇹🇿", example: "712345678", min: 9, max: 9 },
  { code: "256", iso: "UG", name: "Uganda", flag: "🇺🇬", example: "712345678", min: 9, max: 9 },
  { code: "233", iso: "GH", name: "Ghana", flag: "🇬🇭", example: "241234567", min: 9, max: 9 },
  { code: "225", iso: "CI", name: "Costa de Marfil", flag: "🇨🇮", example: "0123456789", min: 10, max: 10 },
  { code: "221", iso: "SN", name: "Senegal", flag: "🇸🇳", example: "701234567", min: 9, max: 9 },
  { code: "212", iso: "MA2", name: "Marruecos (alt)", flag: "🇲🇦", example: "612345678", min: 9, max: 9 },
  { code: "244", iso: "AO", name: "Angola", flag: "🇦🇴", example: "923123456", min: 9, max: 9 },
  { code: "258", iso: "MZ", name: "Mozambique", flag: "🇲🇿", example: "821234567", min: 9, max: 9 },
  { code: "263", iso: "ZW", name: "Zimbabue", flag: "🇿🇼", example: "712345678", min: 9, max: 9 },
  { code: "260", iso: "ZM", name: "Zambia", flag: "🇿🇲", example: "971234567", min: 9, max: 9 },
  { code: "265", iso: "MW", name: "Malaui", flag: "🇲🇼", example: "991234567", min: 9, max: 9 },
  { code: "250", iso: "RW", name: "Ruanda", flag: "🇷🇼", example: "781234567", min: 9, max: 9 },
  { code: "257", iso: "BI", name: "Burundi", flag: "🇧🇮", example: "79123456", min: 8, max: 8 },
  { code: "243", iso: "CD", name: "RD Congo", flag: "🇨🇩", example: "812345678", min: 9, max: 9 },
  { code: "242", iso: "CG", name: "Congo", flag: "🇨🇬", example: "061234567", min: 9, max: 9 },
  { code: "237", iso: "CM", name: "Camerún", flag: "🇨🇲", example: "671234567", min: 9, max: 9 },
  { code: "241", iso: "GA", name: "Gabón", flag: "🇬🇦", example: "06123456", min: 8, max: 8 },
  { code: "226", iso: "BF", name: "Burkina Faso", flag: "🇧🇫", example: "70123456", min: 8, max: 8 },
  { code: "223", iso: "ML", name: "Malí", flag: "🇲🇱", example: "65123456", min: 8, max: 8 },
  { code: "227", iso: "NE", name: "Níger", flag: "🇳🇪", example: "90123456", min: 8, max: 8 },
  { code: "228", iso: "TG", name: "Togo", flag: "🇹🇬", example: "90123456", min: 8, max: 8 },
  { code: "229", iso: "BJ", name: "Benín", flag: "🇧🇯", example: "90123456", min: 8, max: 8 },
  { code: "230", iso: "MU", name: "Mauricio", flag: "🇲🇺", example: "51234567", min: 8, max: 8 },
  { code: "248", iso: "SC", name: "Seychelles", flag: "🇸🇨", example: "2512345", min: 7, max: 7 },
  { code: "253", iso: "DJ", name: "Yibuti", flag: "🇩🇯", example: "77123456", min: 8, max: 8 },
  { code: "252", iso: "SO", name: "Somalia", flag: "🇸🇴", example: "612345678", min: 8, max: 9 },
  { code: "960", iso: "MV", name: "Maldivas", flag: "🇲🇻", example: "7712345", min: 7, max: 7 },
  { code: "977", iso: "NP", name: "Nepal", flag: "🇳🇵", example: "9841234567", min: 10, max: 10 },
  { code: "975", iso: "BT", name: "Bután", flag: "🇧🇹", example: "17123456", min: 8, max: 8 },
  { code: "976", iso: "MN", name: "Mongolia", flag: "🇲🇳", example: "88123456", min: 8, max: 8 },
  { code: "850", iso: "KP", name: "Corea del Norte", flag: "🇰🇵", example: "1912345678", min: 10, max: 10 },
  { code: "670", iso: "TL", name: "Timor Oriental", flag: "🇹🇱", example: "77212345", min: 8, max: 8 },
  { code: "673", iso: "BN", name: "Brunéi", flag: "🇧🇳", example: "7123456", min: 7, max: 7 },
  { code: "679", iso: "FJ", name: "Fiyi", flag: "🇫🇯", example: "7012345", min: 7, max: 7 },
  { code: "675", iso: "PG", name: "Papúa Nueva Guinea", flag: "🇵🇬", example: "70123456", min: 8, max: 8 },
  { code: "678", iso: "VU", name: "Vanuatu", flag: "🇻🇺", example: "5912345", min: 7, max: 7 },
  { code: "685", iso: "WS", name: "Samoa", flag: "🇼🇸", example: "7212345", min: 7, max: 7 },
  { code: "676", iso: "TO", name: "Tonga", flag: "🇹🇴", example: "7712345", min: 7, max: 7 },
  { code: "691", iso: "FM", name: "Micronesia", flag: "🇫🇲", example: "9201234", min: 7, max: 7 },
  { code: "692", iso: "MH", name: "Islas Marshall", flag: "🇲🇭", example: "2351234", min: 7, max: 7 },
  { code: "680", iso: "PW", name: "Palaos", flag: "🇵🇼", example: "7751234", min: 7, max: 7 },
  { code: "674", iso: "NR", name: "Nauru", flag: "🇳🇷", example: "5551234", min: 7, max: 7 },
  { code: "686", iso: "KI", name: "Kiribati", flag: "🇰🇮", example: "72012345", min: 8, max: 8 },
  { code: "688", iso: "TV", name: "Tuvalu", flag: "🇹🇻", example: "901234", min: 6, max: 6 },
  { code: "690", iso: "TK", name: "Tokelau", flag: "🇹🇰", example: "7290", min: 4, max: 5 },
  { code: "682", iso: "CK", name: "Islas Cook", flag: "🇨🇰", example: "71234", min: 5, max: 5 },
  { code: "683", iso: "NU", name: "Niue", flag: "🇳🇺", example: "1234", min: 4, max: 4 },
  { code: "687", iso: "NC", name: "Nueva Caledonia", flag: "🇳🇨", example: "751234", min: 6, max: 6 },
  { code: "689", iso: "PF", name: "Polinesia Francesa", flag: "🇵🇫", example: "87123456", min: 8, max: 8 },
  { code: "508", iso: "PM", name: "San Pedro y Miquelón", flag: "🇵🇲", example: "551234", min: 6, max: 6 },
  { code: "590", iso: "GP", name: "Guadalupe", flag: "🇬🇵", example: "690123456", min: 9, max: 9 },
  { code: "596", iso: "MQ", name: "Martinica", flag: "🇲🇶", example: "696123456", min: 9, max: 9 },
  { code: "594", iso: "GF", name: "Guayana Francesa", flag: "🇬🇫", example: "694123456", min: 9, max: 9 },
  { code: "262", iso: "RE", name: "Reunión", flag: "🇷🇪", example: "692123456", min: 9, max: 9 },
  { code: "269", iso: "KM", name: "Comoras", flag: "🇰🇲", example: "3212345", min: 7, max: 7 },
  { code: "291", iso: "ER", name: "Eritrea", flag: "🇪🇷", example: "7123456", min: 7, max: 7 },
  { code: "297", iso: "AW", name: "Aruba", flag: "🇦🇼", example: "5601234", min: 7, max: 7 },
  { code: "299", iso: "GL", name: "Groenlandia", flag: "🇬🇱", example: "221234", min: 6, max: 6 },
  { code: "298", iso: "FO", name: "Islas Feroe", flag: "🇫🇴", example: "211234", min: 6, max: 6 },
  { code: "354", iso: "IS", name: "Islandia", flag: "🇮🇸", example: "6111234", min: 7, max: 7 },
  { code: "356", iso: "MT", name: "Malta", flag: "🇲🇹", example: "99123456", min: 8, max: 8 },
  { code: "357", iso: "CY", name: "Chipre", flag: "🇨🇾", example: "96123456", min: 8, max: 8 },
  { code: "359", iso: "BG", name: "Bulgaria", flag: "🇧🇬", example: "871234567", min: 9, max: 9 },
  { code: "370", iso: "LT", name: "Lituania", flag: "🇱🇹", example: "61234567", min: 8, max: 8 },
  { code: "371", iso: "LV", name: "Letonia", flag: "🇱🇻", example: "21234567", min: 8, max: 8 },
  { code: "372", iso: "EE", name: "Estonia", flag: "🇪🇪", example: "51234567", min: 7, max: 8 },
  { code: "381", iso: "RS", name: "Serbia", flag: "🇷🇸", example: "601234567", min: 8, max: 10 },
  { code: "382", iso: "ME", name: "Montenegro", flag: "🇲🇪", example: "67123456", min: 8, max: 8 },
  { code: "383", iso: "XK", name: "Kosovo", flag: "🇽🇰", example: "44123456", min: 8, max: 8 },
  { code: "385", iso: "HR", name: "Croacia", flag: "🇭🇷", example: "912345678", min: 8, max: 9 },
  { code: "386", iso: "SI", name: "Eslovenia", flag: "🇸🇮", example: "31123456", min: 8, max: 8 },
  { code: "387", iso: "BA", name: "Bosnia", flag: "🇧🇦", example: "61123456", min: 8, max: 8 },
  { code: "389", iso: "MK", name: "Macedonia del Norte", flag: "🇲🇰", example: "70123456", min: 8, max: 8 },
  { code: "355", iso: "AL", name: "Albania", flag: "🇦🇱", example: "671234567", min: 9, max: 9 },
  { code: "373", iso: "MD", name: "Moldavia", flag: "🇲🇩", example: "62123456", min: 8, max: 8 },
  { code: "377", iso: "MC", name: "Mónaco", flag: "🇲🇨", example: "612345678", min: 8, max: 9 },
  { code: "378", iso: "SM", name: "San Marino", flag: "🇸🇲", example: "66123456", min: 8, max: 10 },
  { code: "379", iso: "VA", name: "Vaticano", flag: "🇻🇦", example: "66123456", min: 8, max: 10 },
  { code: "423", iso: "LI", name: "Liechtenstein", flag: "🇱🇮", example: "661234567", min: 7, max: 9 },
  { code: "421", iso: "SK", name: "Eslovaquia", flag: "🇸🇰", example: "912123456", min: 9, max: 9 },
  { code: "352", iso: "LU", name: "Luxemburgo", flag: "🇱🇺", example: "621123456", min: 9, max: 9 },
  { code: "376", iso: "AD", name: "Andorra", flag: "🇦🇩", example: "312345", min: 6, max: 6 },
  { code: "500", iso: "FK", name: "Islas Malvinas", flag: "🇫🇰", example: "51234", min: 5, max: 5 },
  { code: "501", iso: "BZ", name: "Belice", flag: "🇧🇿", example: "6221234", min: 7, max: 7 },
  { code: "597", iso: "SR", name: "Surinam", flag: "🇸🇷", example: "7412345", min: 6, max: 7 },
  { code: "592", iso: "GY", name: "Guyana", flag: "🇬🇾", example: "6123456", min: 7, max: 7 },
  { code: "1868", iso: "TT", name: "Trinidad y Tobago", flag: "🇹🇹", example: "7123456", min: 7, max: 7 },
  { code: "1876", iso: "JM", name: "Jamaica", flag: "🇯🇲", example: "5123456", min: 7, max: 7 },
  { code: "1242", iso: "BS", name: "Bahamas", flag: "🇧🇸", example: "3591234", min: 7, max: 7 },
  { code: "1246", iso: "BB", name: "Barbados", flag: "🇧🇧", example: "2301234", min: 7, max: 7 },
  { code: "1787", iso: "PR", name: "Puerto Rico", flag: "🇵🇷", example: "7871234567", min: 10, max: 10 },
];

/** Lista única ordenada: Cuba primero, luego alfabético por nombre */
function listCountries() {
  const cuba = COUNTRIES.filter((c) => c.iso === "CU");
  const rest = COUNTRIES.filter((c) => c.iso !== "CU" && !String(c.iso).endsWith("2"))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
  // Evitar duplicados de iso
  const seen = new Set();
  const out = [];
  for (const c of [...cuba, ...rest]) {
    if (seen.has(c.iso)) continue;
    seen.add(c.iso);
    out.push(c);
  }
  return out;
}

function findCountry(isoOrCode) {
  const key = String(isoOrCode || "");
  return COUNTRIES.find((c) => c.iso === key || c.code === key) || null;
}

/**
 * Normaliza a formato Baileys: solo dígitos, país + nacional.
 * Acepta:
 *  - countryIso + national
 *  - full number ya con código de país
 */
function normalizePhone({ countryIso, national, full }) {
  let digits = String(full || "").replace(/\D/g, "");
  const country = findCountry(countryIso) || findCountry("CU");

  if (!digits && national) {
    let nat = String(national).replace(/\D/g, "");
    // Quitar 0 inicial nacional si existe
    if (nat.startsWith("0")) nat = nat.replace(/^0+/, "");
    // Si el usuario pegó el código de país otra vez, no duplicar
    if (nat.startsWith(country.code) && nat.length > country.code.length + 3) {
      digits = nat;
    } else {
      digits = country.code + nat;
    }
  }

  // Si full ya trae todo
  if (full) {
    digits = String(full).replace(/\D/g, "");
  }

  // Validación por país (mejor mensaje, p. ej. Cuba 8 dígitos)
  let usedCountry = country;
  if (country && national) {
    let nat = String(national).replace(/\D/g, "").replace(/^0+/, "");
    const fits = (c, n) => n.length >= c.min && n.length <= c.max;
    const stripped = nat.startsWith(country.code) ? nat.slice(country.code.length) : nat;

    if (fits(country, stripped)) {
      nat = stripped;
    } else {
      // No encaja con el país elegido (p. ej. dejó "Cuba" y escribió un número de
      // Paraguay): intentamos detectar el país por el código al inicio del número
      // (códigos más largos primero: 595 antes que 5).
      const byLen = [...COUNTRIES].sort((a, b) => b.code.length - a.code.length);
      const guess = byLen.find(
        (c) => c.code !== country.code && nat.startsWith(c.code) && fits(c, nat.slice(c.code.length))
      );
      if (guess) {
        usedCountry = guess;
        nat = nat.slice(guess.code.length);
      } else {
        return {
          ok: false,
          error:
            `Para ${country.name} (${country.flag} +${country.code}) el número local suele tener ` +
            `${country.min}${country.min !== country.max ? "–" + country.max : ""} dígitos ` +
            `(ej: ${country.example}). Tu número tiene ${stripped.length}. ` +
            `¿Elegiste bien el país? Si es de otro país, cámbialo en la lista.`,
        };
      }
    }
    digits = usedCountry.code + nat;
  }

  // Longitud global razonable para WhatsApp / Baileys
  if (!digits || digits.length < 8 || digits.length > 15) {
    return { ok: false, error: "El número debe tener entre 8 y 15 dígitos en total (país + número)." };
  }

  return { ok: true, phone: digits, country: usedCountry };
}

module.exports = {
  COUNTRIES,
  listCountries,
  findCountry,
  normalizePhone,
};

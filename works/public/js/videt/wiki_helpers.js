/* infoserver helper functions */

function helpWindow(adr) {
   msgWindow=window.open( adr , "Help", "width=1200, height=800, toolbar=no, location=no, status=no, scrollbars=yes, menubar=yes" ) 
   msgWindow.moveTo(50,50) ;
   msgWindow.focus() ;
}   

function diaFenster(win, adr) {
   msgWindow=window.open( adr , win, "width=612, height=540, toolbar=no, location=no, status=no, scrollbars=no, menubar=no" )
   msgWindow.moveTo(50,50) ;
   msgWindow.focus() ;
}   


function askDelete() {
  var retVal = confirm("Soll das Dokument wirklich endgültig gelöscht werden ?");

  if( retVal == true ){
      return true;
  }else{
      return false;
  }
}


function askDeleteExecute(url) {
//   confirm(url);
   var retVal = confirm("Soll das Dokument wirklich endgültig gelöscht werden ?");

   if( retVal == true ){
      window.location.href = url;
      return true;
  }else{
      return false;
  }
}

// Sendet eine "url?feld=wert&..." per POST statt per GET-Navigation ab (baut
// dynamisch ein verstecktes Formular). CSRF-Schutz: SameSite=Lax-Cookies
// werden bei einer cross-site POST-Anfrage nicht mitgeschickt, bei einer
// einfachen GET-Navigation (z.B. ein präparierter Link) aber schon - daher
// müssen zustandsändernde Aktionen wie Löschen/Umbenennen per POST laufen.
function postAction(urlWithQuery) {
   var parts  = urlWithQuery.split('?');
   var form   = document.createElement('form');
   form.method = 'post';
   form.action = parts[0];
   form.style.display = 'none';
   if (parts[1]) {
      new URLSearchParams(parts[1]).forEach(function(value, key) {
         var input = document.createElement('input');
         input.type  = 'hidden';
         input.name  = key;
         input.value = value;
         form.appendChild(input);
      });
   }
   document.body.appendChild(form);
   form.submit();
}

// POST-Variante von askDeleteExecute — gleiche Bestätigung, aber sendet die
// URL (samt Query-Parametern) per POST statt sie als GET-Ziel zu setzen.
function askDeletePost(urlWithQuery) {
   var retVal = confirm("Soll das Dokument wirklich endgültig gelöscht werden ?");
   if (retVal == true) {
      postAction(urlWithQuery);
      return true;
   } else {
      return false;
   }
}


jQuery(function($){
   $.datepicker.regional['de'] = {clearText: 'löschen', clearStatus: 'aktuelles Datum löschen',
                closeText: 'schließen', closeStatus: 'ohne Änderungen schließen',
                prevText: '<zurück', prevStatus: 'letzten Monat zeigen',
                nextText: 'Vor>', nextStatus: 'nächsten Monat zeigen',
                currentText: 'heute', currentStatus: '',
                monthNames: ['Januar','Februar','März','April','Mai','Juni',
                'Juli','August','September','Oktober','November','Dezember'],
                monthNamesShort: ['Jan','Feb','Mär','Apr','Mai','Jun',
                'Jul','Aug','Sep','Okt','Nov','Dez'],
                monthStatus: 'anderen Monat anzeigen', yearStatus: 'anderes Jahr anzeigen',
                weekHeader: 'Wo', weekStatus: 'Woche des Monats',
                dayNames: ['Sonntag','Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag'],
                dayNamesShort: ['So','Mo','Di','Mi','Do','Fr','Sa'],
                dayNamesMin: ['So','Mo','Di','Mi','Do','Fr','Sa'],
                dayStatus: 'Setze DD als ersten Wochentag', dateStatus: 'Wähle D, M d',
                dateFormat: 'yy-mm-dd', firstDay: 1, 
                initStatus: 'Wähle ein Datum', isRTL: false};
   $.datepicker.setDefaults($.datepicker.regional['de']);
});

$(function() {
   $( ".datepicker" ).datepicker();
});

$(function() {
   $( ".ack_button1" ).button();
});

$(function() {
   $( ".ack_button2" ).button();
});

$(function() {
   $( ".ack_button3" ).button();
});

$(function() {
   $( ".ack_button4" ).button();
});

$(function() {
   $( ".ack_button5" ).button();
});



$(function() {
   $( ".remove_button" ).button();
});

$(function() {
   $( ".send_button" ).button();
});



$(document).ready(function() {

   $("#dialog").dialog({
      bgiframe: true,
      autoOpen: false,
      height: 'auto',
      modal: true,
      buttons: {
         OK: function() {
            $("#dialog > form").submit();
            $(this).dialog('close');
         },
         Abbrechen: function() {
            $(this).dialog('close');
         }
      }
   });


   $("#ack_dialog1").dialog({
      bgiframe: true,
      autoOpen: false,
      height: 'auto',
      modal: true,
      buttons: {
         OK: function() {
            $("#ack_dialog1 > form").submit();
            $(this).dialog('close');
         },
         Abbrechen: function() {
            $(this).dialog('close');
         }
      }
   });

    $("#ack_dialog2").dialog({
    	bgiframe: true,
    	autoOpen: false,
    	height: 'auto',
    	modal: true,
    	buttons: {
    		OK: function() {
    	              $("#ack_dialog2 > form").submit();
    		  $(this).dialog('close');
    		},
    		Abbrechen: function() {
    			$(this).dialog('close');
    		}
    	}
    });

    $("#ack_dialog3").dialog({
    	bgiframe: true,
    	autoOpen: false,
    	height: 'auto',
    	modal: true,
    	buttons: {
    		OK: function() {
    	              $("#ack_dialog3 > form").submit();
    		  $(this).dialog('close');
    		},
    		Abbrechen: function() {
    			$(this).dialog('close');
    		}
    	}
    });

    $("#ack_dialog4").dialog({
    	bgiframe: true,
    	autoOpen: false,
    	height: 'auto',
    	modal: true,
    	buttons: {
    		OK: function() {
    	              $("#ack_dialog4 > form").submit();
    		  $(this).dialog('close');
    		},
    		Abbrechen: function() {
    			$(this).dialog('close');
    		}
    	}
    });

    $("#ack_dialog5").dialog({
    	bgiframe: true,
    	autoOpen: false,
    	height: 'auto',
    	modal: true,
    	buttons: {
    		OK: function() {
    	              $("#ack_dialog5 > form").submit();
    		  $(this).dialog('close');
    		},
    		Abbrechen: function() {
    			$(this).dialog('close');
    		}
    	}
    });

    
    $('.ack_button1').button().click(function(event) {
    	$('#ack_dialog1').dialog('open'); 
    });
 
    $('.ack_button2').button().click(function(event) {
    	$('#ack_dialog2').dialog('open'); 
    });

    $('.ack_button3').button().click(function(event) {
    	$('#ack_dialog3').dialog('open'); 
    });

    $('.ack_button4').button().click(function(event) {
    	$('#ack_dialog4').dialog('open'); 
    });

    $('.ack_button5').button().click(function(event) {
    	$('#ack_dialog5').dialog('open'); 
    });

    $('.remove_button').button().click(function(event) {
    	$('#dialog').dialog('open');
    });

   $('.send_button').button().click(function(event) {
      var form = $(this).closest('form');
      $(form).submit();
   });

});




// http://blogrammierer.de/demo/jquery/confirm/index.php


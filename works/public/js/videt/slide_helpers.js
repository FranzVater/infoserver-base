

/* videt infoserver helper functions */




function shownext () {

   var slide=document.getElementById("next_slide");

   window.location.href = slide ;
}   


function keyRelease (event) { 
   if (!event) 
      event = window.event; 
      if (event.which) { 
         keycode = event.which; 
      } else if (event.keyCode) { 
         keycode = event.keyCode; 
      } 

   var slide=""
   
   if (keycode == 33) {
      slide=document.getElementById("previous_slide");
   } else if (keycode == 34) {
      slide=document.getElementById("next_slide");
   } else if (keycode == 66) {
      slide=document.getElementById("first_slide");
   }
   
   window.location.href = slide ;
} 
          
document.onkeyup = keyRelease; 


$( document ).ready(function() {
   $("div.description").slideDown("slow");
});

